import type { NextRequest } from 'next/server';
import { reply } from '@/engine/http';
import { load } from '@/engine/jobs';
import { linesOpen } from '@/engine/limits';
import { store } from '@/engine/store';
import { here } from '@/engine/voice';
import { own } from '@/pipeline/own.mjs';

/** For the service that watches this server: 200 as long as it can work. Without its database it cannot. */
export function GET(req: NextRequest): Promise<Response> {
  return reply(req, async () => {
    const works = await store().works().catch(() => false);
    return Response.json({ ok: works, voice: own('story', 'en') ? await here() : !!process.env.ELEVENLABS_API_KEY, up: Math.round(process.uptime()), load: load(), lines: linesOpen() }, { status: works ? 200 : 503, headers: { 'cache-control': 'no-store' } });
  });
}
