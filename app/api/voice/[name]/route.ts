import type { NextRequest } from 'next/server';
import { fail, reply } from '@/engine/http';
import { recording } from '@/engine/voice';

/** A recording. In parts if the browser asks for them: only then one can jump inside it. */
export function GET(req: NextRequest, ctx: RouteContext<'/api/voice/[name]'>): Promise<Response> {
  return reply(req, async () => {
    const data = await recording((await ctx.params).name);
    if (!data) return fail(404, 'There is no such recording.');
    const all = new Uint8Array(data);
    const head = { 'content-type': 'audio/mpeg', 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=31536000, immutable' };
    const [, a = '', b = ''] = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') ?? '') ?? [];
    if (!a && !b) return new Response(all, { headers: { ...head, 'content-length': String(all.length) } });
    const from = a ? Number(a) : Math.max(0, all.length - Number(b));
    const to = a && b ? Math.min(Number(b), all.length - 1) : all.length - 1;
    if (from > to) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${all.length}` } });
    return new Response(all.subarray(from, to + 1), { status: 206, headers: { ...head, 'content-range': `bytes ${from}-${to}/${all.length}`, 'content-length': String(to - from + 1) } });
  });
}
