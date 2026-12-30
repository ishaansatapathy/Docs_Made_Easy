import type { NextRequest } from 'next/server';
import { fail, reply } from '@/engine/http';
import { recording } from '@/engine/voice';

/** A recording. In parts if the browser asks for them: only then one can jump inside it. */
export function GET(req: NextRequest, ctx: RouteContext<'/api/voice/[name]'>): Promise<Response> {
  return reply(req, async () => {
    const [, a = '', b = ''] = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') ?? '') ?? [];
    const part = !!(a || b);
    const got = await recording((await ctx.params).name, part ? [a, b] : undefined);
    if (!got) return fail(404, 'There is no such recording.');
    const { data, from, size } = got;
    if (!data.length) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
    return new Response(data, { status: part ? 206 : 200, headers: {
      'content-type': 'audio/mpeg', 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=31536000, immutable', 'content-length': String(data.length),
      ...(part ? { 'content-range': `bytes ${from}-${from + data.length - 1}/${size}` } : {}),
    } });
  });
}
