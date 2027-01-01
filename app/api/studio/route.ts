import type { NextRequest } from 'next/server';
import { fail, onlyStudio, reply } from '@/engine/http';
import { nextOrder } from '@/engine/studio';

/** Our studio at home asks for the next lesson to speak. If there is none, the answer waits a little and is then empty. */
export function POST(req: NextRequest): Promise<Response> {
  return reply(req, async () => {
    if (!(await onlyStudio(req))) return fail(401, 'Only our own studio may ask here.');
    const order = await nextOrder(req.signal);
    return order ? Response.json(order, { headers: { 'cache-control': 'no-store' } }) : new Response(null, { status: 204 });
  });
}
