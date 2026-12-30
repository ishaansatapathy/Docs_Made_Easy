import type { NextRequest } from 'next/server';
import { fail, LOCAL, personOf, reply, visitCookie } from '@/engine/http';
import { isOn, WAYS, type Way } from '@/engine/login';
import { store } from '@/engine/store';

/** Who has signed in here, and how one can. While we build, a way that has no keys yet is shown too, and says so. */
export function GET(req: NextRequest): Promise<Response> {
  return reply(req, async () => {
    const id = await personOf(req);
    const [person, mine] = id ? await Promise.all([store().people.person(id), store().people.ways(id)]) : [];
    const ways = (Object.keys(WAYS) as Way[]).filter((w) => isOn(w) || LOCAL).map((w) => ({ id: w, name: WAYS[w].name, on: isOn(w), ...(mine?.includes(w) ? { mine: true } : {}) }));
    return Response.json({ ways, ...(person ? { person: { id: person.id, name: person.name, email: person.email } } : {}) }, { headers: { 'cache-control': 'private, no-store' } });
  });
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
