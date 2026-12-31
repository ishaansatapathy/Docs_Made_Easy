import type { NextRequest } from 'next/server';
import { pageOf } from '@/engine/course';
import { docFor, fail, live, readerOf, reply } from '@/engine/http';
import { store } from '@/engine/store';

/** The docs as a course. While they are read: how far it is. */
export function GET(req: NextRequest, ctx: RouteContext<'/api/docs/[id]'>): Promise<Response> {
  return reply(req, async () => {
    const { id } = await ctx.params;
    return live(req, [`docs ${id}`], async () => {
      const doc = await docFor(req, id);
      return doc ? pageOf(store(), doc, await readerOf(req)) : fail(404, 'We do not have these docs.');
    }, (now) => now.state === 'reading');
  });
}
