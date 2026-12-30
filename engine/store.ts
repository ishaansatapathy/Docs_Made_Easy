// Where everything is kept: a small database in one file. All functions are async, so that a real server can take its place later.
import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { backup, DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { plain, type Section } from './types';

export type State = 'reading' | 'ready' | 'failed';
export interface DocRow { id: string; url: string; title: string; from: string; state: State; note?: string; total: number; done: number; checked: number }
export interface PageRow { url: string; nr: number; depth: number; group?: string; title: string; md?: string; state: 'todo' | 'ready' | 'empty' | 'failed'; note?: string; etag?: string; modified?: string; hash?: string; words: number; gaps: string[] }
/** A piece of a page: from which section, and which of its blocks. */
export interface Ref { section: string; from: number; to: number }
export interface LessonRow { id: string; doc: string; chapter: number; nr: number; title: string; page: string; anchor?: string; kind: 'idea' | 'list' | 'aside'; words: number; hash: string; refs: Ref[]; /** The place among the parts of one page. */ part: number; parts: number }
export interface ChapterRow { nr: number; title: string; within?: string }
export interface SectionRow extends Section { id: string; page: string; nr: number }
export interface TalkRow { lesson: string; lang: string; style: string; hash: string; state: 'ready' | 'failed'; note?: string; model: string; made: number; talk?: unknown }

export const hash = (s: string | Uint8Array): string => createHash('sha256').update(s).digest('hex').slice(0, 16);

/** A lesson that only one reader gets is kept under a name of its own. */
export const ownName = (lesson: string, reader: string): string => `${reader}~${lesson}`;
export const lessonOf = (name: string): string => name.slice(name.indexOf('~') + 1);
const today = (): string => new Date().toISOString().slice(0, 10);
/** One name for all ways to write a link: http or https, www or not, a slash at the end or not, and without the marks of advertisers. */
export function linkName(link: string): string {
  const url = new URL(link);
  for (const k of [...url.searchParams.keys()]) if (/^(utm_\w+|fbclid|gclid|ref|ref_src)$/i.test(k)) url.searchParams.delete(k);
  url.searchParams.sort();
  return `${url.host.replace(/^www\./, '')}${url.pathname.replace(/\/(index\.html?)?$/, '')}${url.search}`;
}

const TABLES = `
create table if not exists docs (id text primary key, url text not null, title text not null, origin text not null, state text not null, note text, total int not null default 0, done int not null default 0, checked int not null default 0);
create table if not exists pages (doc text not null, url text not null, nr int not null, depth int not null, grp text, title text not null, md text, state text not null, note text, etag text, modified text, hash text, words int not null default 0, gaps text not null default '[]', primary key (doc, url)) without rowid;
create table if not exists sections (id text primary key, doc text not null, page text not null, nr int not null, path text not null, anchor text, blocks text not null) without rowid;
create index if not exists sections_page on sections (doc, page, nr);
create table if not exists chapters (doc text not null, nr int not null, title text not null, within text, primary key (doc, nr)) without rowid;
create table if not exists lessons (id text primary key, doc text not null, chapter int not null, nr int not null, title text not null, page text not null, anchor text, kind text not null, words int not null, hash text not null, refs text not null, part int not null, parts int not null) without rowid;
create index if not exists lessons_doc on lessons (doc, nr);
create table if not exists talks (lesson text not null, lang text not null, style text not null, hash text not null, state text not null, note text, model text not null, made int not null, talk text, primary key (lesson, lang, style)) without rowid;
create index if not exists pages_url on pages (url);
create table if not exists links (link text primary key, doc text not null) without rowid;
create table if not exists noise (doc text primary key, lines text not null) without rowid;
create table if not exists counts (day text not null, what text not null, name text not null, n int not null, primary key (day, what, name)) without rowid;
create index if not exists talks_known on talks (lesson, hash, state, lang, style);
create table if not exists voices (doc text primary key, most int not null, used int not null) without rowid;
create virtual table if not exists words using fts5 (text, section unindexed, doc unindexed, tokenize = 'porter unicode61');
`;

type Row = Record<string, SQLInputValue>;
const drop = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined)) as T;

export class Store {
  private db: DatabaseSync;
  constructor(file: string) {
    this.db = new DatabaseSync(file);
    this.db.exec('pragma journal_mode = wal; pragma synchronous = normal; pragma busy_timeout = 4000;');
    this.db.exec(TABLES);
  }
  close(): void {
    this.db.close();
  }
  /** Whether the database can be read and written. */
  async works(): Promise<boolean> {
    this.run("insert or replace into counts (day, what, name, n) values ('', 'alive', '', ?)", Math.round(Date.now() / 1000));
    return true;
  }
  /** A whole copy in one file, while everybody goes on working. */
  async copyTo(file: string): Promise<void> {
    await backup(this.db, file);
  }
  private all<T>(sql: string, ...values: SQLInputValue[]): T[] {
    return this.db.prepare(sql).all(...values) as T[];
  }
  private run(sql: string, ...values: SQLInputValue[]): void {
    this.db.prepare(sql).run(...values);
  }
  /** All or nothing. */
  private whole(work: () => void): void {
    this.db.exec('begin immediate');
    try {
      work();
      this.db.exec('commit');
    } catch (e) {
      this.db.exec('rollback');
      throw e;
    }
  }

  async doc(id: string): Promise<DocRow | undefined> {
    const [d] = this.all<Row>('select id, url, title, origin as "from", state, note, total, done, checked from docs where id = ?', id);
    return d && (drop(d) as unknown as DocRow);
  }
  async docs(): Promise<DocRow[]> {
    return this.all<Row>('select id, url, title, origin as "from", state, note, total, done, checked from docs order by checked desc').map((d) => drop(d) as unknown as DocRow);
  }
  async saveDoc(d: DocRow): Promise<void> {
    this.run('insert or replace into docs (id, url, title, origin, state, note, total, done, checked) values (?, ?, ?, ?, ?, ?, ?, ?, ?)', d.id, d.url, d.title, d.from, d.state, d.note ?? null, d.total, d.done, d.checked);
  }
  /** One more page is read. */
  async step(id: string): Promise<void> {
    this.run('update docs set done = done + 1 where id = ?', id);
  }

  /** The docs that a link leads to, if we have read them: somebody gave this link before, or it is one of their pages. */
  async docOf(link: string): Promise<string | undefined> {
    const [known] = this.all<{ doc: string }>('select l.doc from links l join docs d on d.id = l.doc where l.link = ?', linkName(link));
    if (known) return known.doc;
    const bare = link.replace(/#.*$/, '').replace(/\/$/, '');
    return this.all<{ doc: string }>("select p.doc from pages p join docs d on d.id = p.doc where p.url in (?, ?) and p.state = 'ready' and d.state = 'ready' and d.origin <> 'one page' order by d.total desc limit 1", bare, `${bare}/`)[0]?.doc;
  }
  async saveLink(link: string, doc: string): Promise<void> {
    this.run('insert or replace into links (link, doc) values (?, ?)', linkName(link), doc);
  }
  /** Whoever gets true looks again whether these docs have changed. Of many at the same moment only one gets it. */
  async claim(id: string, checked: number, now: number): Promise<boolean> {
    return Number(this.db.prepare('update docs set checked = ? where id = ? and checked = ?').run(now, id, checked).changes) > 0;
  }

  /** Lines that stand on many pages of these docs and teach nothing. If only one page is read again, nobody could find them out. */
  async noise(doc: string): Promise<string[]> {
    return JSON.parse(this.all<{ lines: string }>('select lines from noise where doc = ?', doc)[0]?.lines ?? '[]') as string[];
  }
  async saveNoise(doc: string, lines: string[]): Promise<void> {
    this.run('insert or replace into noise (doc, lines) values (?, ?)', doc, JSON.stringify(lines));
  }

  async pages(doc: string): Promise<PageRow[]> {
    return this.all<Row>('select url, nr, depth, grp as "group", title, md, state, note, etag, modified, hash, words, gaps from pages where doc = ? order by nr', doc).map((p) => drop({ ...p, gaps: JSON.parse(String(p.gaps)) }) as unknown as PageRow);
  }
  async savePages(doc: string, pages: PageRow[]): Promise<void> {
    this.whole(() => {
      const put = this.db.prepare('insert or replace into pages (doc, url, nr, depth, grp, title, md, state, note, etag, modified, hash, words, gaps) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
      for (const p of pages) put.run(doc, p.url, p.nr, p.depth, p.group ?? null, p.title, p.md ?? null, p.state, p.note ?? null, p.etag ?? null, p.modified ?? null, p.hash ?? null, p.words, JSON.stringify(p.gaps));
    });
  }
  /** Forgets pages that the docs no longer have. */
  async keepPages(doc: string, urls: string[]): Promise<void> {
    const keep = new Set(urls);
    this.whole(() => {
      for (const p of this.all<{ url: string }>('select url from pages where doc = ?', doc)) {
        if (keep.has(p.url)) continue;
        this.run('delete from pages where doc = ? and url = ?', doc, p.url);
        this.run('delete from sections where doc = ? and page = ?', doc, p.url);
      }
    });
  }

  private section = (r: Row): SectionRow => drop({ ...r, path: JSON.parse(String(r.path)), blocks: JSON.parse(String(r.blocks)) }) as unknown as SectionRow;
  /** In the order of the docs. */
  async sections(doc: string): Promise<SectionRow[]> {
    return this.all<Row>('select s.id, s.page, s.nr, s.path, s.anchor, s.blocks from sections s join pages p on p.doc = s.doc and p.url = s.page where s.doc = ? order by p.nr, s.nr', doc).map(this.section);
  }
  async sectionsById(ids: string[]): Promise<SectionRow[]> {
    const get = this.db.prepare('select id, page, nr, path, anchor, blocks from sections where id = ?');
    return ids.map((id) => get.get(id) as Row | undefined).filter((r): r is Row => !!r).map(this.section);
  }
  async saveSections(doc: string, page: string, sections: Section[]): Promise<void> {
    const seen = new Map<string, number>();
    this.whole(() => {
      this.run('delete from sections where doc = ? and page = ?', doc, page);
      const put = this.db.prepare('insert into sections (id, doc, page, nr, path, anchor, blocks) values (?, ?, ?, ?, ?, ?, ?)');
      sections.forEach((s, nr) => {
        const path = JSON.stringify(s.path);
        const again = seen.get(path) ?? 0;
        seen.set(path, again + 1);
        put.run(hash(`${doc}\n${page}\n${path}\n${again}`), doc, page, nr, path, s.anchor ?? null, JSON.stringify(s.blocks));
      });
    });
  }
  /** Fills the search with everything that is read. */
  async index(doc: string): Promise<void> {
    const list = await this.sections(doc);
    this.whole(() => {
      this.run('delete from words where doc = ?', doc);
      const put = this.db.prepare('insert into words (text, section, doc) values (?, ?, ?)');
      for (const s of list) put.run(`${s.path.join(' ')}\n${s.blocks.map(plain).join('\n')}`, s.id, doc);
    });
  }
  /** The sections that fit a question best. */
  async search(doc: string, question: string, most = 6): Promise<SectionRow[]> {
    const terms = [...new Set(question.toLowerCase().match(/[\p{L}\p{N}_]{2,}/gu) ?? [])].filter((t) => !COMMON.has(t)).slice(0, 24);
    if (!terms.length) return [];
    const hits = this.all<{ section: string }>('select section from words where words match ? and doc = ? order by bm25(words) limit ?', terms.map((t) => `"${t}"`).join(' OR '), doc, most);
    return this.sectionsById(hits.map((h) => h.section));
  }

  async saveMap(doc: string, chapters: ChapterRow[], lessons: LessonRow[]): Promise<void> {
    this.whole(() => {
      this.run('delete from chapters where doc = ?', doc);
      this.run('delete from lessons where doc = ?', doc);
      const c = this.db.prepare('insert into chapters (doc, nr, title, within) values (?, ?, ?, ?)');
      for (const x of chapters) c.run(doc, x.nr, x.title, x.within ?? null);
      const l = this.db.prepare('insert into lessons (id, doc, chapter, nr, title, page, anchor, kind, words, hash, refs, part, parts) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
      for (const x of lessons) l.run(x.id, doc, x.chapter, x.nr, x.title, x.page, x.anchor ?? null, x.kind, x.words, x.hash, JSON.stringify(x.refs), x.part, x.parts);
    });
  }
  async chapters(doc: string): Promise<ChapterRow[]> {
    return this.all<Row>('select nr, title, within from chapters where doc = ? order by nr', doc).map((c) => drop(c) as unknown as ChapterRow);
  }
  private lessonRow = (r: Row): LessonRow => drop({ ...r, refs: JSON.parse(String(r.refs)) }) as unknown as LessonRow;
  async lessons(doc: string): Promise<LessonRow[]> {
    return this.all<Row>('select * from lessons where doc = ? order by nr', doc).map(this.lessonRow);
  }
  async lesson(id: string): Promise<LessonRow | undefined> {
    const [l] = this.all<Row>('select * from lessons where id = ?', id);
    return l && this.lessonRow(l);
  }

  async talk(lesson: string, lang: string, style: string): Promise<TalkRow | undefined> {
    const [t] = this.all<Row>('select * from talks where lesson = ? and lang = ? and style = ?', lesson, lang, style);
    return t && (drop({ ...t, talk: t.talk ? JSON.parse(String(t.talk)) : undefined }) as unknown as TalkRow);
  }
  async saveTalk(t: TalkRow): Promise<void> {
    this.run('insert or replace into talks (lesson, lang, style, hash, state, note, model, made, talk) values (?, ?, ?, ?, ?, ?, ?, ?, ?)', t.lesson, t.lang, t.style, t.hash, t.state, t.note ?? null, t.model, t.made, t.talk === undefined ? null : JSON.stringify(t.talk));
  }
  /** Which lessons of these docs are written already, for everybody or only for this reader. */
  async written(doc: string, reader = ''): Promise<{ lesson: string; lang: string; style: string }[]> {
    return this.all('select distinct l.id as lesson, t.lang, t.style from lessons l join talks t on t.lesson in (l.id, ?2 || l.id) and l.hash = t.hash where l.doc = ?1 and t.state = ?3', doc, reader && ownName('', reader), 'ready');
  }

  /** Counts something for today and gives back how many there are now. It is one single step, so two servers never count the same number. */
  async count(what: string, n = 1, name = ''): Promise<number> {
    return this.all<{ n: number }>('insert into counts (day, what, name, n) values (?, ?, ?, ?) on conflict (day, what, name) do update set n = n + excluded.n returning n', today(), what, name, Math.round(n))[0]!.n;
  }
  async counted(what: string, day = today()): Promise<number> {
    return this.all<{ n: number }>('select coalesce(sum(n), 0) as n from counts where what = ? and day = ?', what, day)[0]!.n;
  }
  /** Everything that was counted since then, the highest number first. */
  async counts(what: string, since = ''): Promise<{ name: string; n: number }[]> {
    return this.all('select name, sum(n) as n from counts where what = ? and day >= ? group by name order by n desc', what, since);
  }

  /** The credits that somebody has agreed to for the voice of these docs, and how many of them are used. */
  async voice(doc: string): Promise<{ most: number; used: number } | undefined> {
    return this.all<{ most: number; used: number }>('select most, used from voices where doc = ?', doc)[0];
  }
  async agreeVoice(doc: string, most: number): Promise<void> {
    this.run('insert into voices (doc, most, used) values (?, ?, 0) on conflict (doc) do update set most = excluded.most', doc, most);
  }
  /** Takes credits for a recording, but only if so many are left. What was not needed comes back as a number below zero. */
  async takeVoice(doc: string, credits: number): Promise<boolean> {
    return Number(this.db.prepare('update voices set used = used + ? where doc = ? and (? <= 0 or used + ? <= most)').run(credits, doc, credits, credits).changes) > 0;
  }
}
const COMMON = new Set('the a an is are was were be been do does did how what why when where which who to of in on for and or not with it its this that these those can could should would will my your i you we they there from as at by if so kya hai ka ki ke ko kaise kyun kab kahan aur mein me se ye yeh wo woh hota hoti hote karna karta kare'.split(' '));

const place = globalThis as { docsStore?: Store };
/** Where the database and the recordings are. ENGINE_DATA names another folder, for tests and for servers. */
export const home = (): string => process.env.ENGINE_DATA || join(process.cwd(), 'data');
/** The one store of this program. */
export function store(): Store {
  if (!place.docsStore) {
    mkdirSync(home(), { recursive: true });
    place.docsStore = new Store(join(home(), 'docs.db'));
  }
  return place.docsStore;
}
