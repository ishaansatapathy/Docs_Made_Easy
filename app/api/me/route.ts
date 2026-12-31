import type { NextRequest } from 'next/server';
import { fail, personOf, reply, visitCookie } from '@/engine/http';
import { aboutMe } from '@/engine/page';
import { store } from '@/engine/store';

/** Who has signed in here, and how one can. */
export function GET(req: NextRequest): Promise<Response> {
  return reply(req, async () => Response.json(await aboutMe(await personOf(req)), { headers: { 'cache-control': 'private, no-store' } }));
}
/** Deletes the account and everything in it. Docs from the web stay, they belong to nobody. */
export function DELETE(req: NextRequest): Promise<Response> {
  return reply(req, async () => {
    const id = await personOf(req);
    if (!id) return fail(401, 'Sign in first.', 'login');
    for (const file of await store().people.remove(id)) await store().deleteDoc(file);
    return Response.json({}, { headers: { 'set-cookie': visitCookie(req, '') } });
  });
}
