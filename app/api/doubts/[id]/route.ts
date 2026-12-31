import type { NextRequest } from 'next/server';
import { askedOf, docFor, fail, live, readerOf, reply, waits, wish } from '@/engine/http';
import { running } from '@/engine/jobs';
import { store } from '@/engine/store';
import type { Answered } from '@/engine/doubt';
import { beingFixed } from '@/engine/wishes';

/** The answer to a doubt, or how far it is. */
export function GET(req: NextRequest, ctx: RouteContext<'/api/doubts/[id]'>): Promise<Response> {
  return reply(req, async () => {
    const { id } = await ctx.params;
    const { style, lang } = wish(req);
    const reader = await readerOf(req);
    return live(req, [id, `who ${reader}`], async () => {
      const progress = running(id);
      if (progress) return { state: 'writing', ...progress };
      const row = id.startsWith('doubt-') ? await store().talk(id, lang, style) : undefined;
      const { wish: open, say } = await askedOf(reader, { id, style, lang });
      if (say && (!row || beingFixed(open))) return say;
      const of = (row?.talk as Answered | undefined)?.doc;
      return row && (!of || (await docFor(req, of))) ? { state: row.state, note: row.note, talk: row.talk } : fail(404, 'We do not have this answer.');
    }, waits);
  });
}
