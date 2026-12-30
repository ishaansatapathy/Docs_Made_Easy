import type { NextRequest } from 'next/server';
import { fail, readerOf, reply } from '@/engine/http';
import { running } from '@/engine/jobs';
import { coverage } from '@/engine/map';
import { store } from '@/engine/store';

/** The docs as a course. While they are read: how far it is. */
export function GET(req: NextRequest, ctx: RouteContext<'/api/docs/[id]'>): Promise<Response> {
  return reply(req, async () => {
    const { id } = await ctx.params;
    const doc = await store().doc(id);
    if (!doc) return fail(404, 'We do not have these docs.');
    const head = { id, title: doc.title, url: doc.url, state: doc.state, total: doc.total, done: doc.done, ...(doc.note ? { note: doc.note } : {}) };
    // The server was started again in the middle of the reading.
    if (doc.state === 'reading' && !running(`docs ${id}`)) return Response.json({ ...head, state: 'stopped' });
    if (doc.state !== 'ready') return Response.json(head);
    const [chapters, lessons, sections, pages, written] = await Promise.all([store().chapters(id), store().lessons(id), store().sections(id), store().pages(id), store().written(id, readerOf(req))]);
    const { blocks, held } = coverage(sections, lessons);
    const ready = new Map<string, string[]>();
    for (const w of written) ready.set(w.lesson, [...(ready.get(w.lesson) ?? []), `${w.style}-${w.lang}`]);
    return Response.json({
      ...head, blocks, held, words: pages.reduce((n, p) => n + p.words, 0), failed: pages.filter((p) => p.state === 'failed').length,
      chapters: chapters.map((c) => ({ ...c, lessons: lessons.filter((l) => l.chapter === c.nr).map((l) => ({ id: l.id, title: l.title, words: l.words, kind: l.kind, ready: ready.get(l.id) ?? [] })) })),
    });
  });
}
