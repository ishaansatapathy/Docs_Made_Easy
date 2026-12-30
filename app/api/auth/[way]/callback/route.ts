import type { NextRequest } from 'next/server';
import { allow, cookie, personOf, readCookie, reply, siteOf, visitCookie } from '@/engine/http';
import { arrive, ownPage, type Trip } from '@/engine/login';
import { store } from '@/engine/store';

/** The person comes back from Google or Claude. */
export function GET(req: NextRequest, ctx: RouteContext<'/api/auth/[way]/callback'>): Promise<Response> {
  return reply(req, async () => {
    const site = siteOf(req);
    const trip = tripOf(readCookie(req, 'trip'));
    const headers = new Headers({ 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' });
    // One trip, one try.
    headers.append('set-cookie', cookie(req, 'trip', '', 0));
    const to = new URL(ownPage(trip?.to ?? null, site), site);
    to.searchParams.delete('login');
    const end = (why?: string): Response => {
      if (why) to.searchParams.set('login', why);
      headers.set('location', to.href);
      return new Response(null, { status: 302, headers });
    };
    if (!trip || trip.way !== (await ctx.params).way) return end('late');
    if (req.nextUrl.searchParams.get('error') === 'access_denied') return end('no');
    try {
      await allow(req, 'login');
      const login = await arrive(trip, site, req.nextUrl.search);
      const now = await personOf(req);
      const person = await store().people.enter(login, trip.add ? now : undefined);
      // This login is somebody else's account already. Nobody is moved there without a word.
      if (trip.add && now && person.id !== now) return end('taken');
      if (person.id !== now) headers.append('set-cookie', visitCookie(req, await store().people.visit(person.id)));
      return end();
    } catch (e) {
      console.error('[engine] login', trip.way, e);
      return end('failed');
    }
  });
}
function tripOf(text: string | undefined): Trip | undefined {
  try {
    return text ? (JSON.parse(Buffer.from(text, 'base64url').toString()) as Trip) : undefined;
  } catch {
    return undefined;
  }
}
