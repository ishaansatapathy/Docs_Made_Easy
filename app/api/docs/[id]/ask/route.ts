import { randomUUID } from 'node:crypto';
import { after, type NextRequest } from 'next/server';
import { z } from 'zod';
import { answer } from '@/engine/doubt';
import { aiOf, fail, reply, Wish } from '@/engine/http';
import { start } from '@/engine/jobs';
import { store } from '@/engine/store';

const Question = Wish.extend({ lesson: z.string().max(40), question: z.string().trim().min(2).max(400) });

/** A doubt about a lesson. Gives back a number under which the answer will be. */
export function POST(req: NextRequest, ctx: RouteContext<'/api/docs/[id]/ask'>): Promise<Response> {
  return reply(req, async () => {
    const { lesson: from, question, style, lang } = Question.parse(await req.json());
    const lesson = await store().lesson(from);
    if (!lesson || lesson.doc !== (await ctx.params).id) return fail(404, 'We do not have this lesson.');
    const ai = aiOf(req);
    const id = `doubt-${randomUUID()}`;
    const work = start(id, (say) => answer(store(), { id, question, lesson, style, lang }, ai, say));
    after(() => work);
    return Response.json({ id });
  });
}
