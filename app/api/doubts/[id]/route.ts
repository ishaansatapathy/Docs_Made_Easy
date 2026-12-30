import type { NextRequest } from 'next/server';
import { docFor, fail, reply, wish } from '@/engine/http';
import { running } from '@/engine/jobs';
import { store } from '@/engine/store';
import type { Answered } from '@/engine/doubt';

/** The answer to a doubt, or how far it is. */
export function GET(req: NextRequest, ctx: RouteContext<'/api/doubts/[id]'>): Promise<Response> {
  return reply(req, async () => {
    const { id } = await ctx.params;
    const { style, lang } = wish(req);
    const progress = running(id);
    if (progress) return Response.json({ state: 'writing', ...progress });
    const row = id.startsWith('doubt-') ? await store().talk(id, lang, style) : undefined;
    const of = (row?.talk as Answered | undefined)?.doc;
    return row && (!of || (await docFor(req, of))) ? Response.json({ state: row.state, note: row.note, talk: row.talk }) : fail(404, 'We do not have this answer.');
  });
}
