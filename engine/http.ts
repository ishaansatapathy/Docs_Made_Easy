// What all addresses of the engine share: errors as plain words, no strangers, and whose AI key is used.
import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { ai, AiError, isCompany, ours, type Ai } from './ai';
import { Refused } from './net';

export const fail = (status: number, error: string, kind?: string): Response => Response.json({ error, ...(kind ? { kind } : {}) }, { status });
/** Does the work of an address and turns every error into words. */
export async function reply(req: NextRequest, work: () => Promise<Response>): Promise<Response> {
  // Another website must not start work through the browser of a visitor.
  const from = req.headers.get('sec-fetch-site');
  if (req.method !== 'GET' && from && from !== 'same-origin' && from !== 'none') return fail(403, 'This only works from our own page.');
  try {
    return await work();
  } catch (e) {
    if (e instanceof Refused) return fail(422, e.message);
    if (e instanceof AiError) return fail(e.kind === 'busy' ? 503 : 422, e.message, e.kind);
    if (e instanceof z.ZodError || e instanceof SyntaxError) return fail(400, 'Something is missing in this request.');
    console.error('[engine]', req.method, req.nextUrl.pathname, e);
    return fail(500, 'Something went wrong on our side. Try again.');
  }
}

/** How a lesson is wanted. */
export const Wish = z.object({ style: z.enum(['story', 'problem']), lang: z.enum(['en', 'hi']) });
export type Wish = z.infer<typeof Wish>;
export const wish = (req: NextRequest): Wish => Wish.parse({ style: req.nextUrl.searchParams.get('style'), lang: req.nextUrl.searchParams.get('lang') });

/** The AI on the computer of the server is only for us, while we build. */
export const LOCAL = process.env.NODE_ENV === 'development' || process.env.AI_COMPANY === 'ollama';
const used = { day: '', times: 0 };
/** The person's own key comes with every request. It is used for this request only: never saved, never logged. Without one it is our key, so many times a day. */
export function aiOf(req: NextRequest): Ai {
  const company = req.headers.get('x-ai-company');
  if (company) {
    if (!isCompany(company) || (company === 'ollama' && !LOCAL)) throw new AiError('We do not know this AI.', 'key');
    return ai(company, req.headers.get('x-ai-key') ?? '', req.headers.get('x-ai-model') ?? '');
  }
  const own = ours();
  if (!own) throw new AiError('Choose an AI first.', 'key');
  const day = new Date().toISOString().slice(0, 10);
  if (used.day !== day) Object.assign(used, { day, times: 0 });
  if (own.company !== 'ollama' && ++used.times > Number(process.env.AI_PER_DAY || 100)) throw new AiError('Our key has done enough for today. Use your own, or come back tomorrow.', 'key');
  return own;
}
