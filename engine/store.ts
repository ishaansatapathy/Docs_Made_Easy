// Everything that is kept, and all questions about it. It can be in a file on this computer or on a server, see db.
import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { Accounts, ACCOUNTS } from './accounts';
import { connect, FileDb, put, ServerDb, type Db, type Lines, type Step, type Value } from './db';
import { tell } from './news';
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
create table if not exists docs (id text primary key, url text not null, title text not null, origin text not null, state text not null, note text, total int not null default 0, done int not null default 0, checked bigint not null default 0);
create table if not exists pages (doc text not null, url text not null, nr int not null, depth int not null, grp text, title text not null, md text, state text not null, note text, etag text, modified text, hash text, words int not null default 0, gaps text not null default '[]', primary key (doc, url)) without rowid;
create table if not exists sections (id text primary key, doc text not null, page text not null, nr int not null, path text not null, anchor text, blocks text not null) without rowid;
create index if not exists sections_page on sections (doc, page, nr);
create table if not exists chapters (doc text not null, nr int not null, title text not null, within text, primary key (doc, nr)) without rowid;
create table if not exists lessons (id text primary key, doc text not null, chapter int not null, nr int not null, title text not null, page text not null, anchor text, kind text not null, words int not null, hash text not null, refs text not null, part int not null, parts int not null) without rowid;
create index if not exists lessons_doc on lessons (doc, nr);
create table if not exists talks (lesson text not null, lang text not null, style text not null, hash text not null, state text not null, note text, model text not null, made bigint not null, talk text, primary key (lesson, lang, style)) without rowid;
create index if not exists pages_url on pages (url);
create table if not exists links (link text primary key, doc text not null) without rowid;
create table if not exists noise (doc text primary key, lines text not null) without rowid;
create table if not exists counts (day text not null, what text not null, name text not null, n int not null, primary key (day, what, name)) without rowid;
create index if not exists talks_known on talks (lesson, hash, state, lang, style);
create table if not exists voices (doc text primary key, most int not null, used int not null) without rowid;
${ACCOUNTS}`;

type Row = Record<string, Value>;
const drop = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined)) as T;

const NONE: Step[] = [];
/** All tables but the search, each with what makes a row the only one of its kind. */
const KEYS: Record<string, string[]> = {
  docs: ['id'], pages: ['doc', 'url'], sections: ['id'], chapters: ['doc', 'nr'], lessons: ['id'], talks: ['lesson', 'lang', 'style'], links: ['link'], noise: ['doc'], counts: ['day', 'what', 'name'], voices: ['doc'],
  people: ['id'], logins: ['company', 'sub'], visits: ['id'], history: ['who', 'doc'], marks: ['who', 'doc', 'way'], seen: ['who', 'lesson'], asked: ['who', 'id', 'lesson'], owners: ['doc', 'who'], passes: ['id'], places: ['who', 'doc'], payments: ['id'], wishes: ['who', 'id', 'style', 'lang'], helpers: ['who'],
};

export class Store {
  private db: Db;
  /** Who has an account, and what belongs to them. */
  readonly people: Accounts;
  /** The tables that this store knows. */
  readonly tables = TABLES;
  /** where: the name of a file, or a database that is open already. */
  constructor(where: string | Db) {
    this.db = typeof where === 'string' ? new FileDb(where, TABLES) : where;
    this.people = new Accounts(this.db);
  }
  close(): Promise<void> {
    return this.db.close();
  }
  /** Whether the database can be read and written. */
  async works(): Promise<boolean> {
    await this.save('counts', { day: '', what: 'alive', name: '', n: Math.round(Date.now() / 1000) }, ['day', 'what', 'name']);
    return true;
  }
  /** Whether a copy can be made from here. A server makes its own. */
  get copies(): boolean {
    return this.db.kind === 'file';
  }
  /** A whole copy in one file, while everybody goes on working. */
  copyTo(file: string): Promise<void> {
    return this.db.copyTo(file);
  }
  /** Brings everything into another database. What is there already gets the new values. */
  async moveTo(other: Db): Promise<Record<string, number>> {
    const moved: Record<string, number> = {};
    for (const [table, keys] of Object.entries(KEYS)) {
      const rows = await this.db.all<Row>(`select * from ${table}`);
      const columns = Object.keys(rows[0] ?? {});
      for (const step of rows.length ? put(table, columns, rows.map((r) => columns.map((c) => r[c]!)), keys) : NONE) await other.whole([step]);
      moved[table] = rows.length;
    }
    const words = await this.db.all<Row>('select text, section, doc from words');
    await other.whole([...new Set(words.map((w) => w.doc!))].map((doc) => ({ sql: 'delete from words where doc = ?', values: [doc] })));
    for (const step of put('words', ['text', 'section', 'doc'], words.map((w) => [w.text!, w.section!, w.doc!]))) await other.whole([step]);
    return moved;
  }
  private all<T>(sql: string, ...values: Value[]): Promise<T[]> {
    return this.db.all<T>(sql, ...values);
  }
  private run(sql: string, ...values: Value[]): Promise<number> {
    return this.db.run(sql, ...values);
  }
  private save(table: string, row: Record<string, Value | undefined>, keys: string[]): Promise<void> {
    return this.db.whole(put(table, Object.keys(row), [Object.values(row).map((v) => v ?? null)], keys));
  }

  async doc(id: string): Promise<DocRow | undefined> {
    const [d] = await this.all<Row>('select id, url, title, origin as "from", state, note, total, done, checked from docs where id = ?', id);
    return d && (drop(d) as unknown as DocRow);
  }
  async docs(): Promise<DocRow[]> {
    return (await this.all<Row>('select id, url, title, origin as "from", state, note, total, done, checked from docs order by checked desc')).map((d) => drop(d) as unknown as DocRow);
  }
  async saveDoc(d: DocRow): Promise<void> {
    await this.save('docs', { id: d.id, url: d.url, title: d.title, origin: d.from, state: d.state, note: d.note, total: d.total, done: d.done, checked: d.checked }, ['id']);
    tell(`docs ${d.id}`);
  }
  /** One more page is read. */
  async step(id: string): Promise<void> {
    await this.run('update docs set done = done + 1 where id = ?', id);
    tell(`docs ${id}`);
  }

  /** The docs that a link leads to, if we have read them: somebody gave this link before, or it is one of their pages. */
  async docOf(link: string): Promise<string | undefined> {
    const [known] = await this.all<{ doc: string }>('select l.doc from links l join docs d on d.id = l.doc where l.link = ?', linkName(link));
    if (known) return known.doc;
    const bare = link.replace(/#.*$/, '').replace(/\/$/, '');
    return (await this.all<{ doc: string }>("select p.doc from pages p join docs d on d.id = p.doc where p.url in (?, ?) and p.state = 'ready' and d.state = 'ready' and d.origin <> 'one page' order by d.total desc limit 1", bare, `${bare}/`))[0]?.doc;
  }
  async saveLink(link: string, doc: string): Promise<void> {
    await this.save('links', { link: linkName(link), doc }, ['link']);
  }
  /** Whoever gets true looks again whether these docs have changed. Of many at the same moment only one gets it. */
  async claim(id: string, checked: number, now: number): Promise<boolean> {
    return (await this.run('update docs set checked = ? where id = ? and checked = ?', now, id, checked)) > 0;
  }

  /** Lines that stand on many pages of these docs and teach nothing. If only one page is read again, nobody could find them out. */
  async noise(doc: string): Promise<string[]> {
    return JSON.parse((await this.all<{ lines: string }>('select lines from noise where doc = ?', doc))[0]?.lines ?? '[]') as string[];
  }
  async saveNoise(doc: string, lines: string[]): Promise<void> {
    await this.save('noise', { doc, lines: JSON.stringify(lines) }, ['doc']);
  }

  async pages(doc: string): Promise<PageRow[]> {
    return (await this.all<Row>('select url, nr, depth, grp as "group", title, md, state, note, etag, modified, hash, words, gaps from pages where doc = ? order by nr', doc)).map((p) => drop({ ...p, gaps: JSON.parse(String(p.gaps)) }) as unknown as PageRow);
  }
  async savePages(doc: string, pages: PageRow[]): Promise<void> {
    // The same address twice in one trip would be refused. The last one counts.
    const once = [...new Map(pages.map((p) => [p.url, p])).values()];
    await this.db.whole(put('pages', ['doc', 'url', 'nr', 'depth', 'grp', 'title', 'md', 'state', 'note', 'etag', 'modified', 'hash', 'words', 'gaps'],
      once.map((p) => [doc, p.url, p.nr, p.depth, p.group ?? null, p.title, p.md ?? null, p.state, p.note ?? null, p.etag ?? null, p.modified ?? null, p.hash ?? null, p.words, JSON.stringify(p.gaps)]), ['doc', 'url']));
  }
  /** Forgets pages that the docs no longer have. */
  async keepPages(doc: string, urls: string[]): Promise<void> {
    const keep = new Set(urls);
    const gone = (await this.all<{ url: string }>('select url from pages where doc = ?', doc)).filter((p) => !keep.has(p.url));
    await this.db.whole(gone.flatMap((p) => [{ sql: 'delete from pages where doc = ? and url = ?', values: [doc, p.url] }, { sql: 'delete from sections where doc = ? and page = ?', values: [doc, p.url] }]));
  }

  private section = (r: Row): SectionRow => drop({ ...r, path: JSON.parse(String(r.path)), blocks: JSON.parse(String(r.blocks)) }) as unknown as SectionRow;
  /** In the order of the docs. */
  async sections(doc: string): Promise<SectionRow[]> {
    return (await this.all<Row>('select s.id, s.page, s.nr, s.path, s.anchor, s.blocks from sections s join pages p on p.doc = s.doc and p.url = s.page where s.doc = ? order by p.nr, s.nr', doc)).map(this.section);
  }
  /** In the order of the ids. */
  async sectionsById(ids: string[]): Promise<SectionRow[]> {
    if (!ids.length) return [];
    const got = new Map((await this.all<Row>(`select id, page, nr, path, anchor, blocks from sections where id in (${ids.map(() => '?').join(', ')})`, ...ids)).map((r) => [String(r.id), r]));
    return ids.map((id) => got.get(id)).filter((r): r is Row => !!r).map(this.section);
  }
  async saveSections(doc: string, page: string, sections: Section[]): Promise<void> {
    const seen = new Map<string, number>();
    const rows = sections.map((s, nr): Value[] => {
      const path = JSON.stringify(s.path);
      const again = seen.get(path) ?? 0;
      seen.set(path, again + 1);
      return [hash(`${doc}\n${page}\n${path}\n${again}`), doc, page, nr, path, s.anchor ?? null, JSON.stringify(s.blocks)];
    });
    await this.db.whole([{ sql: 'delete from sections where doc = ? and page = ?', values: [doc, page] }, ...put('sections', ['id', 'doc', 'page', 'nr', 'path', 'anchor', 'blocks'], rows)]);
  }
  /** Fills the search with everything that is read. */
  async index(doc: string): Promise<void> {
    const list = await this.sections(doc);
    await this.db.whole([{ sql: 'delete from words where doc = ?', values: [doc] }, ...put('words', ['text', 'section', 'doc'], list.map((s) => [`${s.path.join(' ')}\n${s.blocks.map(plain).join('\n')}`, s.id, doc]))]);
  }
  /** The sections that fit a question best. */
  async search(doc: string, question: string, most = 6): Promise<SectionRow[]> {
    const terms = [...new Set(question.toLowerCase().match(/[\p{L}\p{N}_]{2,}/gu) ?? [])].filter((t) => !COMMON.has(t)).slice(0, 24);
    if (!terms.length) return [];
    return this.sectionsById(await this.db.find(doc, terms, most));
  }

  async saveMap(doc: string, chapters: ChapterRow[], lessons: LessonRow[]): Promise<void> {
    await this.db.whole([
      { sql: 'delete from chapters where doc = ?', values: [doc] },
      { sql: 'delete from lessons where doc = ?', values: [doc] },
      ...put('chapters', ['doc', 'nr', 'title', 'within'], chapters.map((x) => [doc, x.nr, x.title, x.within ?? null])),
      ...put('lessons', ['id', 'doc', 'chapter', 'nr', 'title', 'page', 'anchor', 'kind', 'words', 'hash', 'refs', 'part', 'parts'], lessons.map((x) => [x.id, doc, x.chapter, x.nr, x.title, x.page, x.anchor ?? null, x.kind, x.words, x.hash, JSON.stringify(x.refs), x.part, x.parts])),
    ]);
  }
  async chapters(doc: string): Promise<ChapterRow[]> {
    return (await this.all<Row>('select nr, title, within from chapters where doc = ? order by nr', doc)).map((c) => drop(c) as unknown as ChapterRow);
  }
  private lessonRow = (r: Row): LessonRow => drop({ ...r, refs: JSON.parse(String(r.refs)) }) as unknown as LessonRow;
  async lessons(doc: string): Promise<LessonRow[]> {
    return (await this.all<Row>('select * from lessons where doc = ? order by nr', doc)).map(this.lessonRow);
  }
  async lesson(id: string): Promise<LessonRow | undefined> {
    const [l] = await this.all<Row>('select * from lessons where id = ?', id);
    return l && this.lessonRow(l);
  }

  async talk(lesson: string, lang: string, style: string): Promise<TalkRow | undefined> {
    const [t] = await this.all<Row>('select * from talks where lesson = ? and lang = ? and style = ?', lesson, lang, style);
    return t && (drop({ ...t, talk: t.talk ? JSON.parse(String(t.talk)) : undefined }) as unknown as TalkRow);
  }
  async saveTalk(t: TalkRow): Promise<void> {
    await this.save('talks', { ...t, note: t.note, talk: t.talk === undefined ? null : JSON.stringify(t.talk) }, ['lesson', 'lang', 'style']);
  }
  /** Which lessons of these docs are written already, for everybody or only for this reader. */
  async written(doc: string, reader = ''): Promise<{ lesson: string; lang: string; style: string }[]> {
    return this.all('select distinct l.id as lesson, t.lang, t.style from lessons l join talks t on t.lesson in (l.id, ?2 || l.id) and l.hash = t.hash where l.doc = ?1 and t.state = ?3', doc, reader && ownName('', reader), 'ready');
  }

  /** Deletes docs with everything that was made from them. For files whose last owner has gone. */
  async deleteDoc(id: string): Promise<void> {
    await this.db.whole([
      { sql: `delete from talks where lesson in (select id from lessons where doc = ?1) or substr(lesson, length(lesson) - 15) in (select id from lessons where doc = ?1) or (lesson like 'doubt-%' and talk like ?2)`, values: [id, `%"doc":"${id}"%`] },
      ...['pages', 'sections', 'chapters', 'lessons', 'words', 'noise', 'voices', 'links', 'history', 'marks', 'seen', 'asked', 'owners'].map((t) => ({ sql: `delete from ${t} where doc = ?`, values: [id] })),
      { sql: 'delete from docs where id = ?', values: [id] },
    ]);
  }

  /** Counts something for today and gives back how many there are now. It is one single step, so two servers never count the same number. */
  async count(what: string, n = 1, name = ''): Promise<number> {
    return (await this.all<{ n: number }>('insert into counts (day, what, name, n) values (?, ?, ?, ?) on conflict (day, what, name) do update set n = counts.n + excluded.n returning n', today(), what, name, Math.round(n)))[0]!.n;
  }
  async counted(what: string, day = today()): Promise<number> {
    return Number((await this.all<{ n: number }>('select coalesce(sum(n), 0) as n from counts where what = ? and day = ?', what, day))[0]!.n);
  }
  /** Everything that was counted since then, the highest number first. */
  async counts(what: string, since = ''): Promise<{ name: string; n: number }[]> {
    return (await this.all<{ name: string; n: number }>('select name, sum(n) as n from counts where what = ? and day >= ? group by name order by n desc', what, since)).map((c) => ({ name: c.name, n: Number(c.n) }));
  }

  /** The credits that somebody has agreed to for the voice of these docs, and how many of them are used. */
  async voice(doc: string): Promise<{ most: number; used: number } | undefined> {
    return (await this.all<{ most: number; used: number }>('select most, used from voices where doc = ?', doc))[0];
  }
  async agreeVoice(doc: string, most: number): Promise<void> {
    await this.run('insert into voices (doc, most, used) values (?, ?, 0) on conflict (doc) do update set most = excluded.most', doc, most);
  }
  /** Takes credits for a recording, but only if so many are left. What was not needed comes back as a number below zero. */
  async takeVoice(doc: string, credits: number): Promise<boolean> {
    return (await this.run('update voices set used = used + ?1 where doc = ?2 and (?1 <= 0 or used + ?1 <= most)', credits, doc)) > 0;
  }
}
const COMMON = new Set('the a an is are was were be been do does did how what why when where which who to of in on for and or not with it its this that these those can could should would will my your i you we they there from as at by if so kya hai ka ki ke ko kaise kyun kab kahan aur mein me se ye yeh wo woh hota hoti hote karna karta kare'.split(' '));

const place = globalThis as { docsStore?: Store };
/** Where the database and the recordings are. ENGINE_DATA names another folder, for tests and for servers. */
export const home = (): string => process.env.ENGINE_DATA || join(process.cwd(), 'data');
/** The one store of this program: on the server that DATABASE_URL names, else in a file. */
export function store(): Store {
  const old = place.docsStore;
  // While we build, the code changes under a running server. If it knows new tables now, the old store would not have them. It stays with the same database: another DATABASE_URL counts from the next start.
  if (old?.tables !== TABLES) {
    mkdirSync(home(), { recursive: true });
    const address = old?.copies ? undefined : process.env.DATABASE_URL;
    return (place.docsStore = new Store(address ? server(address) : join(home(), 'docs.db')));
  }
  return old;
}
export const server = (address: string): Db => connect(address, TABLES);
/** The same on lines that are open already, for tests. */
export const serverOn = (lines: Lines): Db => new ServerDb(lines, TABLES);
