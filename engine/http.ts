// What all addresses of the engine share: errors as plain words, no strangers, and whose AI key is used.
import { randomUUID } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { ai, AiError, isCompany, ours, type Ai } from './ai';
import { take, TooMuch, visitor, type Work } from './limits';
import { Refused } from './net';
import { hash, store } from './store';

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
export const Wish = z.object({ style: z.enum(['story', 'problem']), lang: z.enum(['en', 'hi']) });
export type Wish = z.infer<typeof Wish>;
export const wish = (req: NextRequest): Wish => Wish.parse({ style: req.nextUrl.searchParams.get('style'), lang: req.nextUrl.searchParams.get('lang') });

/** The AI on the computer of the server is only for us, while we build. */
export const LOCAL = process.env.NODE_ENV === 'development' || process.env.AI_COMPANY === 'ollama';
/** Stands before new work, never before something that is saved already. Throws if this visitor has started too much. */
export function allow(req: NextRequest, work: Work): void {
  if (!LOCAL) take(visitor(req.headers), work);
}
/** Which reader this is: a number that their browser has made up. As long as there is no login, it only decides who gets the lessons that are not good enough for all. */
export function readerOf(req: NextRequest): string {
  const own = req.headers.get('x-reader') ?? '';
  return /^[\w-]{16,40}$/.test(own) ? own : hash(`reader ${visitor(req.headers)}`);
}
/** The person's own key comes with every request. It is used for this request only: never saved, never logged. Without one it is our key, so many times a day. */
export async function aiOf(req: NextRequest): Promise<Ai> {
  allow(req, 'write');
  const company = req.headers.get('x-ai-company');
  if (company) {
    if (!isCompany(company) || (company === 'ollama' && !LOCAL)) throw new AiError('We do not know this AI.', 'key');
    return ai(company, req.headers.get('x-ai-key') ?? '', req.headers.get('x-ai-model') ?? '');
  }
  const own = ours();
  if (!own) throw new AiError('Choose an AI first.', 'key');
  allow(req, 'ours');
  if (own.company !== 'ollama' && (await store().count('our key')) > Number(process.env.AI_PER_DAY || 100)) throw new AiError('Our key has done enough for today. Use your own, or come back tomorrow.', 'key');
  return own;
}
