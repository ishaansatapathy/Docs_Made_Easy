import { after, type NextRequest } from 'next/server';
import { aiOf, appFor, askedOf, fail, lessonFor, live, placeFor, readerOf, reply, waits, wish, type Wish } from '@/engine/http';
import { running, start, workOn } from '@/engine/jobs';
import { store, type LessonRow, type TalkRow } from '@/engine/store';
import { follow } from '@/engine/voice';
import { beingFixed } from '@/engine/wishes';
import { teach, twinOf, written } from '@/engine/write';

/** Where a lesson stands: not written yet, asked for from the app of the person, being written, ready, or failed. */
async function now(lesson: LessonRow | undefined, { style, lang }: Wish, reader: string): Promise<{ state: string } | undefined> {
  if (!lesson) return undefined;
  const progress = running(`${lesson.id} ${style} ${lang}`);
  if (progress) return { state: 'writing', ...progress };
  const row = await written(store(), lesson, style, lang, reader);
  const { wish, say } = await askedOf(reader, { id: lesson.id, style, lang });
  if (say && (beingFixed(wish) || row?.state !== 'ready' || row.hash !== lesson.hash)) return { ...say, ...((await twinOf(store(), lesson, style, lang, reader)) ? { same: true } : {}) };
  // The docs have changed since it was written.
  if (!row || row.hash !== lesson.hash) return { state: 'none' };
  return { state: row.state, ...(row.note ? { note: row.note } : {}), ...(row.talk ? { talk: row.talk } : {}) };
}
const none = (): Response => fail(404, 'We do not have this lesson.');
const say = (state: Awaited<ReturnType<typeof now>>): Response => (state ? Response.json(state) : none());

export function GET(req: NextRequest, ctx: RouteContext<'/api/lessons/[id]/talk'>): Promise<Response> {
  return reply(req, async () => {
    const [{ id }, how] = [await ctx.params, wish(req)];
    const reader = await readerOf(req);
    return live(req, [`${id} ${how.style} ${how.lang}`, `who ${reader}`], async () => {
      const state = await now(await lessonFor(req, id), how, reader);
      // The lessons that are opened most are worth a better AI and a voice first. One that is only made ready is not open yet.
      if (state?.state === 'ready' && !req.nextUrl.searchParams.has('ahead')) await store().count('lesson opened', 1, `${id} ${how.style} ${how.lang}`);
      return state ?? none();
    }, waits);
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
      const place = await placeFor(req, lesson.doc);
      const app = await appFor(req);
      if (app) {
        const { wishes } = store().people;
        const ahead = Math.min(2, Number(req.nextUrl.searchParams.get('ahead')) || 0);
        // Nothing is written ahead for somebody whose app is closed.
        if (!ahead || (await wishes.listens(app.who))) await wishes.ask(app.who, { id, style, lang, lesson: id, doc: lesson.doc }, ahead);
        return say(await now(lesson, { style, lang }, reader));
      }
      const ai = await aiOf(req);
      // The AI on this computer needs a lot of memory. It only writes what somebody has opened, nothing ahead.
      if (ai.company === 'ollama' && req.nextUrl.searchParams.has('ahead')) return say(await now(lesson, { style, lang }, reader));
      let done: TalkRow | undefined;
      // Somebody has changed the language while the lesson was still being written. Then this one waits for its board.
      const first = workOn(`${id} ${style} ${lang === 'en' ? 'hi' : 'en'}`);
      const work = start(`${id} ${style} ${lang}`, async (tell) => (done = await teach(store(), id, style, lang, ai, tell, reader, first))).then(() => place(done)).then(() => (done ? follow(store(), done) : undefined));
      after(() => work);
    }
    return say(await now(lesson, { style, lang }, reader));
  });
}
