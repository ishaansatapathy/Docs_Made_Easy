import type { NextRequest } from 'next/server';
import { ours } from '@/engine/ai';
import { reply } from '@/engine/http';
import { load } from '@/engine/jobs';
import { store } from '@/engine/store';

/** For the service that watches this server: 200 as long as it can work. Without its database it cannot, without an AI it can still show what is saved. */
export function GET(req: NextRequest): Promise<Response> {
  return reply(req, async () => {
    const works = await store().works().catch(() => false);
    return Response.json({ ok: works, ai: !!ours(), voice: !!process.env.ELEVENLABS_API_KEY, up: Math.round(process.uptime()), load: load() }, { status: works ? 200 : 503, headers: { 'cache-control': 'no-store' } });
  });
}
