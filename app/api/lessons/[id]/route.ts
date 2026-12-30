import type { NextRequest } from 'next/server';
import { fail, lessonFor, reply } from '@/engine/http';
import { store } from '@/engine/store';
import { piecesOf } from '@/engine/write';

/** What the docs themselves say in this lesson, word for word. */
export function GET(req: NextRequest, ctx: RouteContext<'/api/lessons/[id]'>): Promise<Response> {
  return reply(req, async () => {
    const lesson = await lessonFor(req, (await ctx.params).id);
    if (!lesson) return fail(404, 'We do not have this lesson.');
    const pieces = await piecesOf(store(), lesson);
    return Response.json({ id: lesson.id, title: lesson.title, url: `${lesson.page}${lesson.anchor ? `#${lesson.anchor}` : ''}`, words: lesson.words, pieces: pieces.map(({ id, block, path }) => ({ id, block, path })) });
  });
}
