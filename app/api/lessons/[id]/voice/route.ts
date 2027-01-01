import { after, type NextRequest } from 'next/server';
import { z } from 'zod';
import { allow, docFor, fail, lessonFor, live, maySpend, readerOf, reply, wish } from '@/engine/http';
import { store } from '@/engine/store';
import { scriptOf, speak, voiceOf, voiceSoon } from '@/engine/voice';
import { written } from '@/engine/write';
import { speakerOf } from '@/lib/speakers';

type Context = RouteContext<'/api/lessons/[id]/voice'>;
type Script = Awaited<ReturnType<typeof scriptOf>>;
async function script(req: NextRequest, ctx: Context): Promise<Script | undefined> {
  const { style, lang } = wish(req);
  const how = { slow: req.nextUrl.searchParams.get('pace') === 'slow', who: speakerOf(req.nextUrl.searchParams.get('who')) };
  const { id } = await ctx.params;
  // The answer to a question is a small lesson of its own.
  if (id.startsWith('doubt-')) {
    const answer = await store().talk(id, lang, style);
    const s = answer?.state === 'ready' ? await scriptOf(store(), answer, how) : undefined;
    return s?.doc && (await docFor(req, s.doc)) ? s : undefined;
  }
  const lesson = await lessonFor(req, id);
  const row = lesson && (await written(store(), lesson, style, lang, await readerOf(req)));
  return row?.state === 'ready' ? scriptOf(store(), row, how) : undefined;
}
const nothing = (): Response => fail(404, 'This lesson is not written yet.');

/** The voice of a lesson, or what it takes to record it. */
export function GET(req: NextRequest, ctx: Context): Promise<Response> {
  return reply(req, async () => {
    const s = await script(req, ctx);
    const lesson = s ? undefined : await lessonFor(req, (await ctx.params).id);
    if (!s && !lesson) return nothing();
    const { style, lang } = wish(req);
    const reader = await readerOf(req);
    return live(req, s ? [`voice ${s.name}`, `who ${reader}`] : [], async () => {
      const now = s ? await voiceOf(store(), s) : await voiceSoon(store(), lesson!, style, lang);
      // Whoever may not decide is not asked.
      return now.state === 'none' && now.cost && !now.may && !(await maySpend(req)) ? { state: 'off' } : now;
    }, (now) => now.state === 'recording');
  });
}
const Yes = z.object({ most: z.number().min(1).max(1e6) });
/** Records it. Our own voice costs nothing and needs no more than the wish. Any other costs credits, so it only happens inside of what somebody has agreed to: for these docs, or now for this one alone, with a number that it must not cross. */
export function POST(req: NextRequest, ctx: Context): Promise<Response> {
  return reply(req, async () => {
    const s = await script(req, ctx);
    if (!s) return nothing();
    const now = await voiceOf(store(), s);
    if (now.state !== 'none') return Response.json(now);
    if (!now.may) {
      const text = await req.text();
      if (!text) return Response.json(now);
      const { most } = Yes.parse(JSON.parse(text));
      if (now.cost && !(await maySpend(req))) return fail(403, 'Only the owner of this site can decide about the voice.');
      if (now.cost > most) return fail(422, `This takes ${now.cost} credits, more than the ${most} you agreed to.`, 'price');
    }
    await allow(req, 'voice');
    const work = speak(store(), s, !now.may);
    after(() => work);
    return Response.json(await voiceOf(store(), s));
  });
}
