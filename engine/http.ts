// What all addresses of the engine share: errors as plain words, no strangers, and whose AI key is used.
import { randomUUID } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { STYLE_IDS } from '../lib/class/types';
import { DAYS } from './accounts';
import { ai, AiError, isCompany, ours, type Ai } from './ai';
import { take, TooMuch, visitor, type Work } from './limits';
import { Refused } from './net';
import { hash, store, type DocRow, type LessonRow } from './store';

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
    if (e instanceof AiError) return fail(e.kind === 'busy' ? 503 : 422, e.message, e.kind);
    if (e instanceof z.ZodError || e instanceof SyntaxError) return fail(400, 'Something is missing in this request.');
    // The same number stands in the answer and in the log, so a report of a reader leads to the right line.
    const nr = randomUUID().slice(0, 8);
    console.error('[engine]', new Date().toISOString(), nr, req.method, req.nextUrl.pathname, e);
    await store().count('error', 1, `${req.method} ${req.nextUrl.pathname.replace(/[0-9a-f-]{12,}/g, '*')}`).catch(() => undefined);
    return Response.json({ error: `Something went wrong on our side. Try again. (${nr})` }, { status: 500, headers: { 'x-request-id': nr } });
  }
}

/** How a lesson is wanted. */
export const Wish = z.object({ style: z.enum(STYLE_IDS), lang: z.enum(['en', 'hi']) });
export type Wish = z.infer<typeof Wish>;
export const wish = (req: NextRequest): Wish => Wish.parse({ style: req.nextUrl.searchParams.get('style'), lang: req.nextUrl.searchParams.get('lang') });

/** The AI on the computer of the server is only for us, while we build. */
export const LOCAL = process.env.NODE_ENV === 'development' || process.env.AI_COMPANY === 'ollama';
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

export const isFile = (doc: DocRow): boolean => !/^https?:/.test(doc.url);
/** The docs, if this reader may see them. What stands on the web is for everybody. A file is only for those who gave it to us, for all others it is not there. */
export async function docFor(req: NextRequest, id: string): Promise<DocRow | undefined> {
  const doc = await store().doc(id);
  return doc && (!isFile(doc) || (await store().people.owns(id, await readerOf(req)))) ? doc : undefined;
}
export async function lessonFor(req: NextRequest, id: string): Promise<LessonRow | undefined> {
  const lesson = await store().lesson(id);
  return lesson && (await docFor(req, lesson.doc)) ? lesson : undefined;
}
/** The person's own key comes with every request. It is used for this request only: never saved, never logged. Without one it is our key, so many times a day. */
export async function aiOf(req: NextRequest): Promise<Ai> {
  await allow(req, 'write');
  const company = req.headers.get('x-ai-company');
  if (company) {
    if (!isCompany(company) || (company === 'ollama' && !LOCAL)) throw new AiError('We do not know this AI.', 'key');
    return ai(company, req.headers.get('x-ai-key') ?? '', req.headers.get('x-ai-model') ?? '');
  }
  const own = ours();
  if (!own) throw new AiError('Choose an AI first.', 'key');
  await allow(req, 'ours');
  if (own.company !== 'ollama' && (await store().count('our key')) > Number(process.env.AI_PER_DAY || 100)) throw new AiError('Our key has done enough for today. Use your own, or come back tomorrow.', 'key');
  return own;
}
