import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { allow, docFor, fail, maySpend, reply, wish } from '@/engine/http';
import { store } from '@/engine/store';
import { agree, docsVoice } from '@/engine/voice';

type Context = RouteContext<'/api/docs/[id]/voice'>;
const Yes = z.object({ most: z.number().min(0).max(1e9) });
const nothing = (): Response => fail(404, 'We do not have these docs.');

/** What a voice for all lessons of these docs takes, and whether somebody has agreed to it. */
export function GET(req: NextRequest, ctx: Context): Promise<Response> {
  return reply(req, async () => {
    const { id } = await ctx.params;
    const { style, lang } = wish(req);
    if ((await docFor(req, id))?.state !== 'ready') return nothing();
    const now = await docsVoice(store(), id, style, lang);
    // Whoever may not decide is not asked.
    return Response.json(now.state === 'ask' && !(await maySpend(req)) ? { state: 'off' } : now);
  });
}
/** The answer to this one question: so many credits at most. 0 means that nothing more is recorded. */
export function POST(req: NextRequest, ctx: Context): Promise<Response> {
  return reply(req, async () => {
    const { id } = await ctx.params;
    const { style, lang } = wish(req);
    const { most } = Yes.parse(await req.json());
    if ((await docFor(req, id))?.state !== 'ready') return nothing();
    if (!(await maySpend(req))) return fail(403, 'Only the owner of this site can decide about the voice.');
    if (most) await allow(req, 'voice');
    return Response.json(await agree(store(), id, style, lang, most));
  });
}
