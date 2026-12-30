import { after, type NextRequest } from 'next/server';
import { aiOf, fail, reply, wish } from '@/engine/http';
import { store, type TalkRow } from '@/engine/store';
import { scriptOf, speak, voiceOf } from '@/engine/voice';

type Context = RouteContext<'/api/lessons/[id]/voice'>;
async function talk(req: NextRequest, ctx: Context): Promise<TalkRow | undefined> {
  const { style, lang } = wish(req);
  const row = await store().talk((await ctx.params).id, lang, style);
  return row?.state === 'ready' ? row : undefined;
}
const nothing = (): Response => fail(404, 'This lesson is not written yet.');

/** The voice of a lesson, or what it would cost to record it. */
export function GET(req: NextRequest, ctx: Context): Promise<Response> {
  return reply(req, async () => {
    const row = await talk(req, ctx);
    return row ? Response.json(await voiceOf(scriptOf(row))) : nothing();
  });
}
/** Records it. This costs credits, so it only happens when somebody asks for it. */
export function POST(req: NextRequest, ctx: Context): Promise<Response> {
  return reply(req, async () => {
    const row = await talk(req, ctx);
    if (!row) return nothing();
    const script = scriptOf(row);
    if ((await voiceOf(script)).state === 'none') {
      // Only Hinglish needs the AI. A missing key is said now, not after the credits are gone.
      const ai = script.lang === 'hi' ? aiOf(req) : undefined;
      const work = speak(script, () => ai!);
      after(() => work);
    }
    return Response.json(await voiceOf(script));
  });
}
