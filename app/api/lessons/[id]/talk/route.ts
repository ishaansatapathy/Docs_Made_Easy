import { after, type NextRequest } from 'next/server';
import { aiOf, fail, reply, wish, type Wish } from '@/engine/http';
import { running, start } from '@/engine/jobs';
import { store } from '@/engine/store';
import { teach } from '@/engine/write';

/** Where a lesson stands: not written yet, being written, ready, or failed. */
async function now(id: string, { style, lang }: Wish): Promise<Response> {
  const progress = running(`${id} ${style} ${lang}`);
  if (progress) return Response.json({ state: 'writing', ...progress });
  const [lesson, row] = await Promise.all([store().lesson(id), store().talk(id, lang, style)]);
  if (!lesson) return fail(404, 'We do not have this lesson.');
  // The docs have changed since it was written.
  if (!row || row.hash !== lesson.hash) return Response.json({ state: 'none' });
  return Response.json({ state: row.state, note: row.note, talk: row.talk });
}
export function GET(req: NextRequest, ctx: RouteContext<'/api/lessons/[id]/talk'>): Promise<Response> {
  return reply(req, async () => now((await ctx.params).id, wish(req)));
}
/** Writes the lesson, if it is not written yet. */
export function POST(req: NextRequest, ctx: RouteContext<'/api/lessons/[id]/talk'>): Promise<Response> {
  return reply(req, async () => {
    const { id } = await ctx.params;
    const { style, lang } = wish(req);
    const [lesson, row] = await Promise.all([store().lesson(id), store().talk(id, lang, style)]);
    if (lesson && !(row?.state === 'ready' && row.hash === lesson.hash) && !running(`${id} ${style} ${lang}`)) {
      const ai = aiOf(req);
      // The AI on this computer needs a lot of memory. It only writes what somebody has opened, nothing ahead.
      if (ai.company === 'ollama' && req.nextUrl.searchParams.has('ahead')) return now(id, { style, lang });
      const work = start(`${id} ${style} ${lang}`, (say) => teach(store(), id, style, lang, ai, say));
      after(() => work);
    }
    return now(id, { style, lang });
  });
}
