import { after, type NextRequest } from 'next/server';
import { aiOf, allow, docFor, fail, lessonFor, readerOf, reply, wish } from '@/engine/http';
import { store } from '@/engine/store';
import { scriptOf, speak, voiceOf } from '@/engine/voice';
import { written } from '@/engine/write';

type Context = RouteContext<'/api/lessons/[id]/voice'>;
type Script = Awaited<ReturnType<typeof scriptOf>>;
async function script(req: NextRequest, ctx: Context): Promise<Script | undefined> {
  const { style, lang } = wish(req);
  const { id } = await ctx.params;
  // The answer to a question is a small lesson of its own.
  if (id.startsWith('doubt-')) {
    const answer = await store().talk(id, lang, style);
    const s = answer?.state === 'ready' ? await scriptOf(store(), answer) : undefined;
    return s?.doc && (await docFor(req, s.doc)) ? s : undefined;
  }
  const lesson = await lessonFor(req, id);
  const row = lesson && (await written(store(), lesson, style, lang, await readerOf(req)));
  return row?.state === 'ready' ? scriptOf(store(), row) : undefined;
}
const nothing = (): Response => fail(404, 'This lesson is not written yet.');

/** The voice of a lesson, or whether it may be recorded. */
export function GET(req: NextRequest, ctx: Context): Promise<Response> {
  return reply(req, async () => {
    const s = await script(req, ctx);
    return s ? Response.json(await voiceOf(store(), s)) : nothing();
  });
}
/** Records it. This costs credits, so it only happens inside of what somebody has agreed to for these docs. */
export function POST(req: NextRequest, ctx: Context): Promise<Response> {
  return reply(req, async () => {
    const s = await script(req, ctx);
    if (!s) return nothing();
    const now = await voiceOf(store(), s);
    if (now.state !== 'none' || !now.may) return Response.json(now);
    await allow(req, 'voice');
    // Only Hinglish needs the AI. A missing key is said now, not after the credits are gone.
    const ai = s.lang === 'hi' ? await aiOf(req) : undefined;
    const work = speak(store(), s, () => ai!);
    after(() => work);
    return Response.json(await voiceOf(store(), s));
  });
}
