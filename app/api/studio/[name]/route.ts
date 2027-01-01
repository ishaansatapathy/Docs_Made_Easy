import type { NextRequest } from 'next/server';
import { fail, onlyStudio, reply } from '@/engine/http';
import { brought, gaveUp, stillAt } from '@/engine/studio';

/** The studio brings a recording as a form (sound, time). With {} it says that it is still speaking, with {wrong} that it could not. wanted: whether somebody still waits for it. */
export function POST(req: NextRequest, ctx: RouteContext<'/api/studio/[name]'>): Promise<Response> {
  return reply(req, async () => {
    if (!(await onlyStudio(req))) return fail(401, 'Only our own studio may bring something here.');
    const { name } = await ctx.params;
    if (req.headers.get('content-type')?.startsWith('multipart/form-data')) {
      const form = await req.formData();
      const [sound, time] = [form.get('sound'), form.get('time')];
      if (!(sound instanceof File) || typeof time !== 'string') return fail(400, 'Something is missing in this request.');
      return Response.json({ wanted: brought(name, new Uint8Array(await sound.arrayBuffer()), JSON.parse(time)) });
    }
    const { wrong } = (await req.json()) as { wrong?: unknown };
    if (typeof wrong !== 'string') return Response.json({ wanted: stillAt(name) });
    gaveUp(name, wrong);
    return Response.json({ wanted: false });
  });
}
