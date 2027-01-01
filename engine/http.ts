// What all addresses of the engine share: errors as plain words, no strangers, and whose AI key is used.
import { randomUUID } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { STYLE_IDS } from '../lib/class/types';
import { DAYS } from './accounts';
import { ai, AiError, isCompany, type Ai } from './ai';
import { line, take, TooMuch, visitor, type Work } from './limits';
import { Refused } from './net';
import { Ear, LOOK } from './news';
import { roomOf, selling, testing } from './pay';
import { PlanError } from './plans';
import { hash, store, type DocRow, type LessonRow, type TalkRow } from './store';
import { isStudio } from './studio';
import type { WishRow, WishState } from './wishes';

export const fail = (status: number, error: string, kind?: string): Response => Response.json({ error, ...(kind ? { kind } : {}) }, { status });
/** The biggest request in bytes: a file, and everything else. */
const FILE = 41 * 1024 * 1024;
const JSON_MOST = 64 * 1024;
/** Does the work of an address and turns every error into words. */
export async function reply(req: NextRequest, work: () => Promise<Response>): Promise<Response> {
  // Another website must not start work through the browser of a visitor.
  const from = req.headers.get('sec-fetch-site');
  if (req.method !== 'GET' && from && from !== 'same-origin' && from !== 'none') return fail(403, 'This only works from our own page.');
  // Whoever does not say how much is coming could send without end.
  if (req.headers.has('transfer-encoding')) return fail(411, 'This request does not say how big it is.');
  if (Number(req.headers.get('content-length') ?? 0) > (req.headers.get('content-type')?.startsWith('multipart/form-data') ? FILE : JSON_MOST)) return fail(413, 'This is too big. At most 40 MB.');
  try {
    return await work();
  } catch (e) {
    if (e instanceof Refused) return fail(422, e.message);
    if (e instanceof TooMuch) return Response.json({ error: e.message, kind: 'busy' }, { status: 429, headers: { 'retry-after': String(e.seconds) } });
    if (e instanceof PlanError) return fail({ login: 401, plan: 402, pay: 503 }[e.kind], e.message, e.kind);
    if (e instanceof AiError) return fail(e.kind === 'busy' ? 503 : 422, e.message, e.kind);
    if (e instanceof z.ZodError || e instanceof SyntaxError) return fail(400, 'Something is missing in this request.');
    // The same number stands in the answer and in the log, so a report of a reader leads to the right line.
    const nr = randomUUID().slice(0, 8);
    console.error('[engine]', new Date().toISOString(), nr, req.method, req.nextUrl.pathname, e);
    await store().count('error', 1, `${req.method} ${req.nextUrl.pathname.replace(/[0-9a-f-]{12,}/g, '*')}`).catch(() => undefined);
    return Response.json({ error: `Something went wrong on our side. Try again. (${nr})` }, { status: 500, headers: { 'x-request-id': nr } });
  }
}

/** Whether a lesson or an answer is on its way. */
export const waits = (now: { state: string }): boolean => now.state === 'writing' || now.state === 'asked';

/** What a page sends that wants to hear every change, line by line, and not only how it is now. */
const LINE_BY_LINE = 'application/x-ndjson';
/** Every change is worth a line, but not more than four a second. */
const PAUSE = 250;
/** A sign of life, so that nothing in between takes the line for dead. */
const ALIVE = 20_000;
/** After that the page asks once more. So a line never lives on an old visit. */
const LONGEST = 10 * 60_000;
/**
 * Says how something is. If it is not finished and the page listens, the line stays open and every change goes out as one line of JSON, until it is finished.
 * about: the topics that can change it. look: how it is now, or the answer for a mistake. busy: whether it can still change.
 * Without a free line it is one plain answer. Then the page asks again by itself, as it does after every line that ends early.
 */
export async function live<T extends object>(req: NextRequest, about: string[], look: () => Promise<T | Response>, busy: (now: T) => boolean): Promise<Response> {
  const ear = new Ear(about);
  let now: T | Response;
  try {
    now = await look();
  } catch (e) {
    ear.close();
    throw e;
  }
  const end = now instanceof Response || !busy(now) || !req.headers.get('accept')?.includes(LINE_BY_LINE) ? undefined : line((await personOf(req)) ?? visitor(req.headers));
  if (now instanceof Response || !end) {
    ear.close();
    return now instanceof Response ? now : Response.json(now, { headers: { 'cache-control': 'no-store' } });
  }
  const gone = new AbortController();
  const leave = (): void => gone.abort();
  req.signal.addEventListener('abort', leave, { once: true });
  const words = new TextEncoder();
  const first = JSON.stringify(now);
  const body = new ReadableStream<Uint8Array>({
    async start(to) {
      const say = (text: string): void => {
        if (!gone.signal.aborted) to.enqueue(words.encode(`${text}\n`));
      };
      const until = Date.now() + LONGEST;
      let [said, at] = [first, Date.now()];
      try {
        // Safari shows nothing before the first 1024 bytes.
        say(first.padEnd(1024));
        while (!gone.signal.aborted && Date.now() < until) {
          await ear.next(Math.min(LOOK, until - Date.now()), gone.signal);
          if (gone.signal.aborted) break;
          const next = await look();
          // It is not there any more. The page asks once more and hears why.
          if (next instanceof Response) break;
          const text = JSON.stringify(next);
          if (text !== said || Date.now() - at > ALIVE) {
            say(text === said ? '' : text);
            [said, at] = [text, Date.now()];
          }
          if (!busy(next)) break;
          await new Promise((ok) => setTimeout(ok, PAUSE));
        }
      } catch (e) {
        console.error('[engine] line', req.nextUrl.pathname, e);
      } finally {
        ear.close();
        end();
        req.signal.removeEventListener('abort', leave);
        if (!gone.signal.aborted) to.close();
      }
    },
    cancel: leave,
  });
  // Nobody in between may collect the lines, or pack them together.
  return new Response(body, { headers: { 'content-type': LINE_BY_LINE, 'cache-control': 'no-store, no-transform', 'x-accel-buffering': 'no' } });
}

/** How a lesson is wanted. */
export const Wish = z.object({ style: z.enum(STYLE_IDS), lang: z.enum(['en', 'hi']) });
export type Wish = z.infer<typeof Wish>;
export const wish = (req: NextRequest): Wish => Wish.parse({ style: req.nextUrl.searchParams.get('style'), lang: req.nextUrl.searchParams.get('lang') });

/** The AI on the computer of the server is only for us, while we build. */
export const LOCAL = process.env.NODE_ENV === 'development';
/** Our own address, as the world sees it. Behind a proxy this program cannot know it, so SITE says it. */
export const siteOf = (req: NextRequest): string => (process.env.SITE ? new URL(process.env.SITE).origin : req.nextUrl.origin);
const secure = (req: NextRequest): boolean => siteOf(req).startsWith('https:');
/** With this beginning a browser only takes a cookie over a safe line, and no other website of the same family can set it. */
const cookieName = (req: NextRequest, name: string): string => `${secure(req) ? '__Host-' : ''}docs-${name}`;
export const readCookie = (req: NextRequest, name: string): string | undefined => req.cookies.get(cookieName(req, name))?.value;
/** No script of a page can read it, and other websites cannot use it. seconds: 0 deletes it. */
export const cookie = (req: NextRequest, name: string, value: string, seconds: number): string => `${cookieName(req, name)}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${secure(req) ? '; Secure' : ''}`;
export const visitCookie = (req: NextRequest, secret: string): string => cookie(req, 'visit', secret, secret ? DAYS * 86400 : 0);

/** Who has signed in here, if anybody. */
export async function personOf(req: NextRequest): Promise<string | undefined> {
  const secret = readCookie(req, 'visit');
  return secret ? store().people.visitor(secret) : undefined;
}
/** The person, their apps, and how many docs they may have. */
export const meOf = (id: string) => Promise.all([store().people.person(id), store().people.passes.list(id), selling() ? roomOf(store(), id) : undefined]);
/** The number that a browser has made up for somebody who has not signed in. */
export const browserOf = (req: NextRequest): string | undefined => /^[\w-]{16,40}$/.exec(req.headers.get('x-reader') ?? '')?.[0];
/** Which reader this is: the person who has signed in, else the number of their browser. It decides who gets the lessons that are not good enough for all, and who may open a file. */
export async function readerOf(req: NextRequest): Promise<string> {
  return (await personOf(req)) ?? browserOf(req) ?? hash(`reader ${visitor(req.headers)}`);
}
/** Stands before new work, never before something that is saved already. Throws if this visitor has started too much. Many people of one school have the same address, so whoever has signed in is counted alone. */
export async function allow(req: NextRequest, work: Work): Promise<void> {
  if (!LOCAL) take((await personOf(req)) ?? visitor(req.headers), work);
}
/** The recordings cost our credits. While we build, everybody may agree to them, later only the people that OWNER_EMAILS names. */
export async function maySpend(req: NextRequest): Promise<boolean> {
  if (LOCAL) return true;
  const who = await personOf(req);
  const email = who && (await store().people.proven(who));
  return !!email && (process.env.OWNER_EMAILS ?? '').toLowerCase().split(/[\s,;]+/).includes(email);
}

/** Whether it is our own studio that asks. Whoever only guesses gets few tries. */
export async function onlyStudio(req: NextRequest): Promise<boolean> {
  if (isStudio(req.headers.get('authorization'))) return true;
  await allow(req, 'key');
  return false;
}

export const isFile = (doc: DocRow): boolean => !/^https?:/.test(doc.url);
/** The docs, if this reader may see them. What stands on the web is for everybody. A file is only for those who gave it to us, for all others it is not there. */
export async function docOf(reader: string, id: string): Promise<DocRow | undefined> {
  const doc = await store().doc(id);
  return doc && (!isFile(doc) || (await store().people.owns(id, reader))) ? doc : undefined;
}
export const docFor = async (req: NextRequest, id: string): Promise<DocRow | undefined> => docOf(await readerOf(req), id);
export async function lessonFor(req: NextRequest, id: string): Promise<LessonRow | undefined> {
  const lesson = await store().lesson(id);
  return lesson && (await docFor(req, lesson.doc)) ? lesson : undefined;
}
/** Stands before something new is written from these docs: is there a place for them? Gives back what takes the place, for the moment when it is written. */
export async function placeFor(req: NextRequest, doc: string): Promise<(done?: TalkRow) => Promise<void>> {
  if (!selling()) return async () => undefined;
  const who = await personOf(req);
  if (!who) throw new PlanError('Sign in to have lessons made. Your first docs are free.', 'login');
  const { plans } = store().people;
  await plans.check(who, doc, testing());
  return async (done) => void (done?.state === 'ready' && (await plans.take(who, doc, testing())));
}
/** The app that this person has connected, if they did not choose an AI with a key. Then it writes, and not we. */
export async function appFor(req: NextRequest): Promise<{ who: string; app: string } | undefined> {
  const who = req.headers.has('x-ai-company') ? undefined : await personOf(req);
  const [first] = who ? await store().people.passes.list(who) : [];
  return first && { who: who!, app: first.app };
}
/** Whether this waits for the app of the person, and what their page shows about it. */
export async function askedOf(who: string, w: Pick<WishRow, 'id' | 'style' | 'lang'>): Promise<{ wish?: WishRow; say?: { state: 'asked'; app: string; step: WishState; listens: boolean } }> {
  const { wishes, passes } = store().people;
  const found = await wishes.get(who, w);
  if (!found) return {};
  const [[app], listens] = await Promise.all([passes.list(who), wishes.listens(who)]);
  return app ? { wish: found, say: { state: 'asked', app: app.app, step: found.state, listens } } : {};
}
/** The AI is always the person's own. Its key comes with every request and is used for this request only: never saved, never logged. */
export async function aiOf(req: NextRequest): Promise<Ai> {
  await allow(req, 'write');
  const company = req.headers.get('x-ai-company');
  if (!company) throw new AiError('Choose the AI that writes your lessons.', 'key');
  if (!isCompany(company) || (company === 'ollama' && !LOCAL)) throw new AiError('We do not know this AI.', 'key');
  return ai(company, req.headers.get('x-ai-key') ?? '', req.headers.get('x-ai-model') ?? '');
}
