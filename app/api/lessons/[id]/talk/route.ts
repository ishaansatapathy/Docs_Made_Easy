import { after, type NextRequest } from 'next/server';
import { aiOf, fail, lessonFor, readerOf, reply, wish, type Wish } from '@/engine/http';
import { running, start } from '@/engine/jobs';
import { store, type LessonRow, type TalkRow } from '@/engine/store';
import { follow } from '@/engine/voice';
import { teach, written } from '@/engine/write';

/** Where a lesson stands: not written yet, being written, ready, or failed. */
async function now(lesson: LessonRow | undefined, { style, lang }: Wish, reader: string): Promise<{ state: string } | undefined> {
  if (!lesson) return undefined;
  const progress = running(`${lesson.id} ${style} ${lang}`);
  if (progress) return { state: 'writing', ...progress };
  const row = await written(store(), lesson, style, lang, reader);
  // The docs have changed since it was written.
  if (!row || row.hash !== lesson.hash) return { state: 'none' };
  return { state: row.state, ...(row.note ? { note: row.note } : {}), ...(row.talk ? { talk: row.talk } : {}) };
}
const say = (state: Awaited<ReturnType<typeof now>>): Response => (state ? Response.json(state) : fail(404, 'We do not have this lesson.'));

export function GET(req: NextRequest, ctx: RouteContext<'/api/lessons/[id]/talk'>): Promise<Response> {
  return reply(req, async () => {
    const [{ id }, how] = [await ctx.params, wish(req)];
    const state = await now(await lessonFor(req, id), how, await readerOf(req));
    // The lessons that are opened most are worth a better AI and a voice first.
    if (state?.state === 'ready') await store().count('lesson opened', 1, `${id} ${how.style} ${how.lang}`);
    return say(state);
  });
}
/** Writes the lesson, if it is not written yet. */
export function POST(req: NextRequest, ctx: RouteContext<'/api/lessons/[id]/talk'>): Promise<Response> {
  return reply(req, async () => {
    const { id } = await ctx.params;
    const { style, lang } = wish(req);
    const reader = await readerOf(req);
    const lesson = await lessonFor(req, id);
    const row = lesson && (await written(store(), lesson, style, lang, reader));
    if (lesson && !(row?.state === 'ready' && row.hash === lesson.hash) && !running(`${id} ${style} ${lang}`)) {
      const ai = await aiOf(req);
      // The AI on this computer needs a lot of memory. It only writes what somebody has opened, nothing ahead.
      if (ai.company === 'ollama' && req.nextUrl.searchParams.has('ahead')) return say(await now(lesson, { style, lang }, reader));
      let done: TalkRow | undefined;
      const work = start(`${id} ${style} ${lang}`, async (tell) => (done = await teach(store(), id, style, lang, ai, tell, reader))).then(() => (done ? follow(store(), done, ai) : undefined));
      after(() => work);
    }
    return say(await now(lesson, { style, lang }, reader));
  });
}
