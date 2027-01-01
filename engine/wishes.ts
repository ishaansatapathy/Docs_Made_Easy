// What somebody has opened on the website and wants written by their own app, like Claude Code. A website cannot wake up such an app, so the wish waits here until the app asks for it.
import type { Lang, Style } from '../lib/class/types';
import { put, type Db } from './db';
import { tell } from './news';

/** id: the lesson, or the name of an answer. ahead: 0 if somebody waits for it, 1 for the next lesson, 2 for the one after it. helpers: when the app of somebody asked the last time, and since when it has had nothing to do. */
export const WISHES = `
create table if not exists wishes (who text not null, id text not null, style text not null, lang text not null, lesson text not null, doc text not null, question text, ahead int not null, state text not null, made bigint not null, at bigint not null, primary key (who, id, style, lang)) without rowid;
create table if not exists helpers (who text primary key, idle bigint not null, seen bigint not null) without rowid;
`;
/** open: nobody has it yet. taken: the app writes it. fixing: it is saved, and the app corrects it. */
export type WishState = 'open' | 'taken' | 'fixing';
export interface Wanted { id: string; style: Style; lang: Lang; /** The lesson itself, or the one that the question is about. */ lesson: string; doc: string; question?: string }
export interface WishRow extends Wanted { ahead: number; state: WishState; made: number; at: number }

const MINUTE = 60_000;
/** After that an app was closed in the middle of the work, and the wish is free again. */
const LOST = 8 * MINUTE;
/** So long a lesson that is saved waits for its corrections. */
const FIXING = 2 * MINUTE;
/** An app that listens asks again within this time. It also has to think in between. */
const NEAR = 80_000;
const OLD = 24 * 60 * MINUTE;
/** Nobody waits for more than this. */
const MOST = 30;

export class Wishes {
  private db: Db;
  constructor(db: Db) {
    this.db = db;
  }
  /** Somebody wants this. If the same lesson is wanted in another style now, the one before is not needed any more. */
  async ask(who: string, w: Wanted, ahead = 0, now = Date.now()): Promise<void> {
    const old = await this.get(who, w);
    // Asked for again: it comes first, and what was only written ahead is really wanted now.
    if (old) {
      await this.db.run('update wishes set ahead = ?, made = ? where who = ? and id = ? and style = ? and lang = ?', Math.min(old.ahead, ahead), now, who, w.id, w.style, w.lang);
      return tell(`who ${who}`);
    }
    const steps = put('wishes', ['who', 'id', 'style', 'lang', 'lesson', 'doc', 'question', 'ahead', 'state', 'made', 'at'], [[who, w.id, w.style, w.lang, w.lesson, w.doc, w.question ?? null, ahead, 'open', now, now]], ['who', 'id', 'style', 'lang']);
    await this.db.whole([
      { sql: 'delete from wishes where made < ?', values: [now - OLD] },
      { sql: "delete from wishes where who = ? and id = ? and state = 'open'", values: [who, w.id] },
      ...steps,
    ]);
    const all = await this.db.all<{ made: number }>('select made from wishes where who = ? order by made desc limit 1 offset ?', who, MOST);
    if (all[0]) await this.db.run("delete from wishes where who = ? and state = 'open' and made <= ?", who, Number(all[0].made));
    tell(`who ${who}`);
  }
  async get(who: string, { id, style, lang }: Pick<Wanted, 'id' | 'style' | 'lang'>): Promise<WishRow | undefined> {
    const [row] = await this.db.all<WishRow>('select * from wishes where who = ? and id = ? and style = ? and lang = ?', who, id, style, lang);
    return row && read(row);
  }
  /** The next one for the app: what somebody waits for comes first, and of that the newest. Two apps never get the same. */
  async next(who: string, now = Date.now()): Promise<WishRow | undefined> {
    for (let i = 0; i < 5; i++) {
      const [row] = await this.db.all<WishRow>("select * from wishes where who = ? and made > ? and (state = 'open' or at < ?) order by ahead, made desc limit 1", who, now - OLD, now - LOST);
      if (!row) return undefined;
      const w = read(row);
      if (await this.db.run("update wishes set state = 'taken', at = ? where who = ? and id = ? and style = ? and lang = ? and state = ? and at = ?", now, who, w.id, w.style, w.lang, w.state, w.at)) {
        tell(`who ${who}`);
        return w;
      }
    }
    return undefined;
  }
  /** It is saved, but the app was told what to correct. */
  async fixing(who: string, w: Pick<Wanted, 'id' | 'style' | 'lang'>, now = Date.now()): Promise<void> {
    await this.db.run("update wishes set state = 'fixing', at = ? where who = ? and id = ? and style = ? and lang = ?", now, who, w.id, w.style, w.lang);
    tell(`who ${who}`);
  }
  async done(who: string, w: Pick<Wanted, 'id' | 'style' | 'lang'>): Promise<void> {
    await this.db.run('delete from wishes where who = ? and id = ? and style = ? and lang = ?', who, w.id, w.style, w.lang);
    tell(`who ${who}`);
  }
  /** The app has asked for work. Gives back for how long there has been none. */
  async heard(who: string, busy = false, now = Date.now()): Promise<number> {
    const [was] = await this.db.all<{ idle: number; seen: number }>('select idle, seen from helpers where who = ?', who);
    // After a break it begins again.
    const idle = !was || busy || now - Number(was.seen) > 3 * MINUTE ? now : Number(was.idle);
    await this.db.whole(put('helpers', ['who', 'idle', 'seen'], [[who, idle, now]], ['who']));
    // It was not there before.
    if (!was || now - Number(was.seen) > NEAR) tell(`who ${who}`);
    return now - idle;
  }
  /** The app has been told to stop, or its line has ended. */
  async rest(who: string): Promise<void> {
    await this.db.run('delete from helpers where who = ?', who);
    tell(`who ${who}`);
  }
  /** Whether an app is there that takes the next wish by itself. */
  async listens(who: string, now = Date.now()): Promise<boolean> {
    const [there] = await this.db.all("select who from helpers where who = ? and seen > ? union all select who from wishes where who = ? and state <> 'open' and at > ? limit 1", who, now - NEAR, who, now - LOST);
    return !!there;
  }
  /** What the app is doing now, for every page of the person. */
  async doing(who: string, now = Date.now()): Promise<{ state: 'away' | 'there' | 'writing'; /** What it writes. */ lesson?: string; question?: string; /** So many wait for it. */ open: number }> {
    const [[taken], [open], listens] = await Promise.all([
      this.db.all<WishRow>("select * from wishes where who = ? and state <> 'open' and at > ? order by at desc limit 1", who, now - LOST),
      this.db.all<{ n: number }>("select count(*) as n from wishes where who = ? and state = 'open' and ahead = 0 and made > ?", who, now - OLD),
      this.listens(who, now),
    ]);
    // A lesson that is saved is only being corrected for a short time.
    const busy = taken && read(taken);
    if (busy && (busy.state === 'taken' || beingFixed(busy, now))) return { state: 'writing', lesson: busy.lesson, ...(busy.question ? { question: busy.question } : {}), open: Number(open!.n) };
    return { state: listens ? 'there' : 'away', open: Number(open!.n) };
  }
}
const read = (w: WishRow): WishRow => {
  const { question, ...rest } = w;
  return { ...rest, ahead: Number(w.ahead), made: Number(w.made), at: Number(w.at), ...(question ? { question } : {}) };
};
/** Whether the lesson that is saved already is about to be replaced by a better one. */
export const beingFixed = (w: WishRow | undefined, now = Date.now()): boolean => w?.state === 'fixing' && w.at > now - FIXING;
