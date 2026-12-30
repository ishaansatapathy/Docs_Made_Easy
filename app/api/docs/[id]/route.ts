import type { NextRequest } from 'next/server';
import { courseOf } from '@/engine/course';
import { docFor, fail, readerOf, reply } from '@/engine/http';
import { running } from '@/engine/jobs';
import { store } from '@/engine/store';

/** The docs as a course. While they are read: how far it is. */
export function GET(req: NextRequest, ctx: RouteContext<'/api/docs/[id]'>): Promise<Response> {
  return reply(req, async () => {
    const { id } = await ctx.params;
    const doc = await docFor(req, id);
    if (!doc) return fail(404, 'We do not have these docs.');
    const head = { id, title: doc.title, url: doc.url, state: doc.state, total: doc.total, done: doc.done, ...(doc.note ? { note: doc.note } : {}) };
    // The server was started again in the middle of the reading.
    if (doc.state === 'reading' && !running(`docs ${id}`)) return Response.json({ ...head, state: 'stopped' });
    if (doc.state !== 'ready') return Response.json(head);
    return Response.json({ ...head, ...(await courseOf(store(), doc, await readerOf(req))) });
  });
}
