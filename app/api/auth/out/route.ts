import type { NextRequest } from 'next/server';
import { readCookie, reply, visitCookie } from '@/engine/http';
import { store } from '@/engine/store';

/** Signs out. The visit ends here too, not only in the browser. */
export function POST(req: NextRequest): Promise<Response> {
  return reply(req, async () => {
    const secret = readCookie(req, 'visit');
    if (secret) await store().people.leave(secret);
    return Response.json({}, { headers: { 'set-cookie': visitCookie(req, '') } });
  });
}
