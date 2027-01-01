import { randomUUID } from 'node:crypto';
import { after, type NextRequest } from 'next/server';
import { z } from 'zod';
import { answer, answered, answerId } from '@/engine/doubt';
import { aiOf, appFor, fail, lessonFor, placeFor, readerOf, reply, Wish } from '@/engine/http';
import { running, start } from '@/engine/jobs';
import { store, type TalkRow } from '@/engine/store';
import { follow } from '@/engine/voice';
import { trusted } from '@/engine/write';

const Question = Wish.extend({ lesson: z.string().max(40), question: z.string().trim().min(2).max(400), /** The step at which the lesson was stopped. */ step: z.number().int().min(0).max(99).optional() });

/** A doubt about a lesson. Gives back a number under which the answer will be. If somebody has asked the same before, it is there already and needs no AI. */
export function POST(req: NextRequest, ctx: RouteContext<'/api/docs/[id]/ask'>): Promise<Response> {
  return reply(req, async () => {
    const { lesson: from, question, style, lang, step } = Question.parse(await req.json());
    const lesson = await lessonFor(req, from);
    if (!lesson || lesson.doc !== (await ctx.params).id) return fail(404, 'We do not have this lesson.');
    const doubt = { question, lesson, style, lang, ...(step === undefined ? {} : { at: step }), reader: await readerOf(req) };
    const shared = await answerId(store(), doubt);
    await store().count('answer asked');
    if (running(shared) || (await answered(store(), shared, { style, lang }))) return Response.json({ id: shared });
    const place = await placeFor(req, lesson.doc);
    const app = await appFor(req);
    if (app) {
      const own = `doubt-${randomUUID()}`;
      await store().people.wishes.ask(app.who, { id: own, style, lang, lesson: from, doc: lesson.doc, question });
      return Response.json({ id: own });
    }
    const ai = await aiOf(req);
    const id = trusted(ai) ? shared : `doubt-${randomUUID()}`;
    let done: TalkRow | undefined;
    const work = start(id, async (say) => (done = await answer(store(), { id, ...doubt }, ai, say))).then(() => place(done)).then(() => (done ? follow(store(), done) : undefined));
    after(() => work);
    return Response.json({ id });
  });
}
