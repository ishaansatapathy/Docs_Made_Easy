// People who have signed in, and what belongs to them: their docs, how far they are, what they asked, and the files they gave us.
// Whoever has not signed in is a number that their browser made up. When they sign in, everything under that number becomes theirs.
import { createHash, randomBytes } from 'node:crypto';
import { put, type Db, type Step, type Value } from './db';
import { Passes, PASSES } from './passes';
import { PLACES, Plans } from './plans';
import { WISHES, Wishes } from './wishes';

export const ACCOUNTS = `
create table if not exists people (id text primary key, email text, name text not null, made bigint not null) without rowid;
create unique index if not exists people_email on people (email);
create table if not exists logins (company text not null, sub text not null, who text not null, email text, made bigint not null, primary key (company, sub)) without rowid;
create index if not exists logins_who on logins (who);
create table if not exists visits (id text primary key, who text not null, made bigint not null, ends bigint not null) without rowid;
create index if not exists visits_who on visits (who);
create table if not exists history (who text not null, doc text not null, began bigint not null, opened bigint not null, lesson text, style text, lang text, primary key (who, doc)) without rowid;
create table if not exists seen (who text not null, lesson text not null, doc text not null, at bigint not null, primary key (who, lesson)) without rowid;
create index if not exists seen_doc on seen (who, doc);
create table if not exists marks (who text not null, doc text not null, way text not null, lesson text not null, step int not null, at bigint not null, primary key (who, doc, way)) without rowid;
create table if not exists asked (who text not null, id text not null, lesson text not null, doc text not null, question text not null, style text not null, lang text not null, at bigint not null, primary key (who, id, lesson)) without rowid;
create index if not exists asked_doc on asked (who, doc);
create table if not exists owners (doc text not null, who text not null, primary key (doc, who)) without rowid;
create index if not exists owners_who on owners (who);
${PASSES}${PLACES}${WISHES}`;

export interface Person { id: string; name: string; email?: string }
/** What a company says about somebody who signs in with it. */
export interface Login { company: string; /** Their number there. It never changes, an address can. */ sub: string; name?: string; email?: string; /** The company makes sure that this address is theirs. */ proven: boolean }
export interface Question { id: string; lesson: string; question: string; style: string; lang: string }
/** The two ways through docs: all of them in one go, or lesson by lesson. Each has a mark of its own. */
export type Way = 'all' | 'parts';
/** Where somebody has stopped: the lesson, and the step in it from 0. */
export interface Mark { way: Way; lesson: string; step: number }
/** What somebody did with some docs. */
export interface Done { doc: string; mark?: Mark; lesson?: string; style?: string; lang?: string; seen?: string[]; asked?: Question[] }
export interface Opened { doc: string; title: string; url: string; pages: number; lessons: number; seen: number; opened: number; lesson?: string }

/** A visit ends after so many days. Then one signs in again. */
export const DAYS = 60;
const sha = (s: string): string => createHash('sha256').update(s).digest('hex');
/** The colon keeps the two apart: no browser can make up a number that looks like a person. */
const newId = (): string => `p:${randomBytes(12).toString('hex')}`;
const isTaken = (e: unknown): boolean => /unique|duplicate key/i.test((e as Error).message);

export class Accounts {
  private db: Db;
  /** The apps that may work for somebody. */
  readonly passes: Passes;
  /** How many docs they may have lessons made for. */
  readonly plans: Plans;
  /** What their app should write for them. */
  readonly wishes: Wishes;
  constructor(db: Db) {
    this.db = db;
    this.passes = new Passes(db);
    this.plans = new Plans(db);
    this.wishes = new Wishes(db);
  }

  /** The person behind a login. A new one is made if nobody has it yet. */
  async enter(login: Login): Promise<Person> {
    const known = await this.known(login);
    if (known) return known;
    const email = login.email?.trim().toLowerCase();
    let who: string | undefined;
    if (email && login.proven) {
      const [same] = await this.db.all<{ id: string; there: number }>('select p.id, (select count(*) from logins l where l.who = p.id and l.company = ?) as there from people p where p.email = ?', login.company, email);
      // The same address with another number at the same company: the address belongs to somebody else now.
      if (same && !Number(same.there)) who = same.id;
    }
    const steps: Step[] = [];
    if (!who) {
      const [taken] = email && login.proven ? await this.db.all('select id from people where email = ?', email) : [];
      who = newId();
      steps.push(...put('people', ['id', 'email', 'name', 'made'], [[who, email && login.proven && !taken ? email : null, nameOf(login), Date.now()]]));
    }
    steps.push(...put('logins', ['company', 'sub', 'who', 'email', 'made'], [[login.company, login.sub, who, email ?? null, Date.now()]]));
    // The first name that we hear is better than the one made from an address.
    if (login.name) steps.push({ sql: "update people set name = ? where id = ? and name = ''", values: [login.name.slice(0, 80), who] });
    try {
      await this.db.whole(steps);
    } catch (e) {
      // Two windows signed in at the same moment. The other one was first.
      const now = isTaken(e) ? await this.known(login) : undefined;
      if (now) return now;
      throw e;
    }
    return (await this.person(who))!;
  }
  private async known({ company, sub }: Login): Promise<Person | undefined> {
    const [l] = await this.db.all<{ who: string }>('select who from logins where company = ? and sub = ?', company, sub);
    return l && this.person(l.who);
  }
  async person(id: string): Promise<Person | undefined> {
    const [p] = await this.db.all<{ id: string; name: string; email: string | null; other: string | null }>('select p.id, p.name, p.email, (select min(l.email) from logins l where l.who = p.id) as other from people p where p.id = ?', id);
    const email = p?.email ?? p?.other;
    return p && { id: p.id, name: p.name || (email ?? '').split('@')[0]!, ...(email ? { email } : {}) };
  }
  /** The address that is surely theirs. */
  async proven(who: string): Promise<string | undefined> {
    return (await this.db.all<{ email: string | null }>('select email from people where id = ?', who))[0]?.email ?? undefined;
  }
  /** Makes room for somebody who has not signed in yet. It becomes theirs when they come with this address. Only for us, from the command line. */
  async expect(address: string): Promise<Person> {
    const email = address.trim().toLowerCase();
    await this.db.whole([{ sql: "insert into people (id, email, name, made) values (?, ?, '', ?) on conflict (email) do nothing", values: [newId(), email, Date.now()] }]);
    return (await this.person((await this.db.all<{ id: string }>('select id from people where email = ?', email))[0]!.id))!;
  }

  /** Begins a visit. The secret goes to the browser. Here only its fingerprint is kept, so nobody can sign in with what stands in the database. */
  async visit(who: string, now = Date.now()): Promise<string> {
    const secret = randomBytes(32).toString('base64url');
    await this.db.whole([{ sql: 'delete from visits where ends < ?', values: [now] }, ...put('visits', ['id', 'who', 'made', 'ends'], [[sha(secret), who, now, now + DAYS * 864e5]])]);
    return secret;
  }
  /** Who this is, as long as the visit lasts. */
  async visitor(secret: string, now = Date.now()): Promise<string | undefined> {
    return (await this.db.all<{ who: string }>('select who from visits where id = ? and ends > ?', sha(secret), now))[0]?.who;
  }
  async leave(secret: string): Promise<void> {
    await this.db.run('delete from visits where id = ?', sha(secret));
  }

  /** What a browser had before its person signed in: files, and lessons that were written only for them. */
  async bring(reader: string, who: string): Promise<void> {
    if (reader.startsWith('p:')) return;
    const mine = (await this.db.all<{ lesson: string }>('select distinct lesson from talks where substr(lesson, 1, ?) = ?', reader.length + 1, `${reader}~`)).map((t) => t.lesson);
    await this.db.whole([
      { sql: 'insert into owners (doc, who) select doc, ?1 from owners where who = ?2 on conflict (doc, who) do nothing', values: [who, reader] },
      { sql: 'delete from owners where who = ?', values: [reader] },
      ...mine.flatMap((name): Step[] => {
        const to = `${who}~${name.slice(reader.length + 1)}`;
        return [
          { sql: 'insert into talks (lesson, lang, style, hash, state, note, model, made, talk) select ?1, lang, style, hash, state, note, model, made, talk from talks where lesson = ?2 on conflict (lesson, lang, style) do nothing', values: [to, name] },
          { sql: 'delete from talks where lesson = ?', values: [name] },
        ];
      }),
    ]);
  }

  /** This person has given us this file. */
  async own(doc: string, who: string): Promise<void> {
    await this.db.whole(put('owners', ['doc', 'who'], [[doc, who]], ['doc', 'who']));
  }
  async owns(doc: string, who: string): Promise<boolean> {
    return (await this.db.all('select doc from owners where doc = ? and who = ?', doc, who)).length > 0;
  }

  /** Writes down what somebody did. later: this comes from a browser that did not know the account yet, so what the account knows already is newer. */
  async note(who: string, list: Done[], later = false, now = Date.now()): Promise<void> {
    await this.db.whole(list.flatMap((h): Step[] => [
      { sql: `insert into history (who, doc, began, opened, lesson, style, lang) values (?, ?, ?, ?, ?, ?, ?) on conflict (who, doc) do ${later ? 'nothing' : 'update set opened = excluded.opened, lesson = coalesce(excluded.lesson, history.lesson), style = coalesce(excluded.style, history.style), lang = coalesce(excluded.lang, history.lang)'}`,
        values: [who, h.doc, now, now, h.lesson ?? null, h.style ?? null, h.lang ?? null] },
      ...(h.mark ? (later ? many('marks', MARK, [[who, h.doc, h.mark.way, h.mark.lesson, h.mark.step, now]], ['who', 'doc', 'way']) : put('marks', MARK, [[who, h.doc, h.mark.way, h.mark.lesson, h.mark.step, now]], ['who', 'doc', 'way'])) : []),
      ...many('seen', ['who', 'lesson', 'doc', 'at'], once(h.seen ?? [], (l) => l).map((l) => [who, l, h.doc, now]), ['who', 'lesson']),
      ...many('asked', ['who', 'id', 'lesson', 'doc', 'question', 'style', 'lang', 'at'], once(h.asked ?? [], (q) => `${q.id} ${q.lesson}`).map((q, i) => [who, q.id, q.lesson, h.doc, q.question, q.style, q.lang, now - i]), ['who', 'id', 'lesson']),
    ]));
  }
  /** The docs that somebody has opened, the last one first. */
  async history(who: string): Promise<Opened[]> {
    const rows = await this.db.all<{ doc: string; title: string; url: string; pages: number; lessons: number; seen: number; opened: number; lesson: string | null }>(`
      select h.doc, d.title, d.url, d.total as pages, h.opened, h.lesson,
        (select count(*) from lessons l where l.doc = h.doc) as lessons, (select count(*) from seen s join lessons l on l.id = s.lesson where s.who = h.who and s.doc = h.doc) as seen
      from history h join docs d on d.id = h.doc where h.who = ? order by h.opened desc, d.title limit 200`, who);
    return rows.map(({ lesson, ...r }) => ({ ...r, ...(lesson ? { lesson } : {}) }));
  }
  /** Where somebody is in some docs. */
  async place(who: string, doc: string): Promise<{ lesson?: string; style?: string; lang?: string; /** The one that was used last comes first. */ marks: Mark[]; seen: string[]; asked: Question[] } | undefined> {
    const [h] = await this.db.all<{ lesson: string | null; style: string | null; lang: string | null }>('select lesson, style, lang from history where who = ? and doc = ?', who, doc);
    if (!h) return undefined;
    const [marks, seen, asked] = await Promise.all([
      this.marks(who, doc),
      this.db.all<{ lesson: string }>('select lesson from seen where who = ? and doc = ? order by at', who, doc),
      this.db.all<Question>('select id, lesson, question, style, lang from asked where who = ? and doc = ? order by at desc limit 500', who, doc),
    ]);
    return { ...(h.lesson ? { lesson: h.lesson } : {}), ...(h.style ? { style: h.style } : {}), ...(h.lang ? { lang: h.lang } : {}), marks, seen: seen.map((s) => s.lesson), asked };
  }
  async marks(who: string, doc: string): Promise<Mark[]> {
    return (await this.db.all<Mark>('select way, lesson, step from marks where who = ? and doc = ? order by at desc', who, doc)).map((m) => ({ ...m, step: Number(m.step) }));
  }
  /** Takes docs out of the history, with everything that somebody did in them. */
  async forget(who: string, doc: string): Promise<void> {
    await this.db.whole(['history', 'marks', 'seen', 'asked', 'owners', 'wishes'].map((t) => ({ sql: `delete from ${t} where who = ? and doc = ?`, values: [who, doc] })));
  }

  /** Deletes a person and everything about them. Payments stay for the books, but nothing in them leads to the person. Gives back the files that belong to nobody any more. */
  async remove(who: string): Promise<string[]> {
    const alone = await this.alone(who);
    await this.db.whole([
      ...['logins', 'visits', 'passes', 'history', 'marks', 'seen', 'asked', 'owners', 'places', 'wishes', 'helpers'].map((t) => ({ sql: `delete from ${t} where who = ?`, values: [who] })),
      { sql: "update payments set who = '' where who = ?", values: [who] },
      { sql: 'delete from talks where substr(lesson, 1, ?) = ?', values: [who.length + 1, `${who}~`] },
      { sql: 'delete from people where id = ?', values: [who] },
    ]);
    return alone;
  }
  /** Files that only this person has given us. doc: only look at this one. */
  async alone(who: string, doc?: string): Promise<string[]> {
    return (await this.db.all<{ doc: string }>(`select o.doc from owners o where o.who = ?1 and not exists (select 1 from owners x where x.doc = o.doc and x.who <> ?1)${doc ? ' and o.doc = ?2' : ''}`, who, ...(doc ? [doc] : []))).map((o) => o.doc);
  }
}

const MARK = ['who', 'doc', 'way', 'lesson', 'step', 'at'];
const nameOf = (l: Login): string => (l.name ?? '').trim().slice(0, 80);
const once = <T>(list: T[], key: (t: T) => string): T[] => [...new Map(list.map((t) => [key(t), t])).values()];
/** New rows go in, and what is there stays as it is. */
function many(table: string, columns: string[], rows: Value[][], keys: string[]): Step[] {
  return put(table, columns, rows).map((s) => ({ ...s, sql: `${s.sql} on conflict (${keys.join(', ')}) do nothing` }));
}
