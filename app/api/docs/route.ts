import { after, type NextRequest } from 'next/server';
import { z } from 'zod';
import { allow, fail, reply } from '@/engine/http';
import { begin } from '@/engine/ingest';
import { start } from '@/engine/jobs';
import { store } from '@/engine/store';

const MOST = 40 * 1024 * 1024;

/** Opens docs: a link as JSON, or a file from a form. The reading goes on after the answer. */
export function POST(req: NextRequest): Promise<Response> {
  return reply(req, async () => {
    const form = req.headers.get('content-type')?.startsWith('multipart/form-data');
    if (Number(req.headers.get('content-length') ?? 0) > MOST) return fail(413, 'This file is too big. At most 40 MB.');
    const file = form ? (await req.formData()).get('file') : undefined;
    if (form && !(file instanceof File)) return fail(400, 'There is no file in this request.');
    const { id, go } = await begin(store(), file instanceof File ? { file: { name: file.name, data: new Uint8Array(await file.arrayBuffer()) } } : { link: z.object({ link: z.string().min(3).max(2000) }).parse(await req.json()).link }, () => allow(req, 'docs'));
    if (go) {
      const work = start(`docs ${id}`, go).catch((e: unknown) => console.error('[engine] docs', id, e));
      after(() => work);
    }
    return Response.json({ id });
  });
}
/** The docs that are read already. Files that somebody uploaded are nobody else's business, and neither is the whole link. */
export function GET(req: NextRequest): Promise<Response> {
  return reply(req, async () => Response.json((await store().docs()).filter((d) => d.state === 'ready' && /^https?:/.test(d.url)).slice(0, 24).map(({ id, title, url, total }) => ({ id, title, host: new URL(url).hostname.replace(/^www\./, ''), pages: total }))));
}
