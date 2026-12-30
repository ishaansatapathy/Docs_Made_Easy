import { after, type NextRequest } from 'next/server';
import { aiOf, allow, fail, readerOf, reply, wish } from '@/engine/http';
import { store } from '@/engine/store';
import { scriptOf, speak, voiceOf } from '@/engine/voice';
import { written } from '@/engine/write';

type Context = RouteContext<'/api/lessons/[id]/voice'>;
type Script = Awaited<ReturnType<typeof scriptOf>>;
async function script(req: NextRequest, ctx: Context): Promise<Script | undefined> {
  const { style, lang } = wish(req);
  const lesson = await store().lesson((await ctx.params).id);
  const row = lesson && (await written(store(), lesson, style, lang, readerOf(req)));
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
    allow(req, 'voice');
    // Only Hinglish needs the AI. A missing key is said now, not after the credits are gone.
    const ai = s.lang === 'hi' ? await aiOf(req) : undefined;
    const work = speak(store(), s, () => ai!);
    after(() => work);
    return Response.json(await voiceOf(store(), s));
  });
}
