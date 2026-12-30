import type { NextRequest } from 'next/server';
import { allow, cookie, fail, reply, siteOf } from '@/engine/http';
import { isOn, isWay, leave, ownPage } from '@/engine/login';

/** Sends the person to Google or Claude. to: the page they come back to. add: they are signed in already, and want this way too. */
export function GET(req: NextRequest, ctx: RouteContext<'/api/auth/[way]'>): Promise<Response> {
  return reply(req, async () => {
    const { way } = await ctx.params;
    if (!isWay(way)) return fail(404, 'We do not know this way to sign in.');
    const site = siteOf(req);
    const to = ownPage(req.nextUrl.searchParams.get('to'), site);
    if (!isOn(way)) return away(site, to, 'off');
    try {
      await allow(req, 'login');
      const { url, trip } = await leave(way, site, to, req.nextUrl.searchParams.has('add'));
      return new Response(null, { status: 302, headers: { location: url.href, 'cache-control': 'no-store', 'set-cookie': cookie(req, 'trip', Buffer.from(JSON.stringify(trip)).toString('base64url'), 600) } });
    } catch (e) {
      // The company does not answer. The page says so, and everything else goes on working.
      console.error('[engine] login', way, e);
      return away(site, to, 'failed');
    }
  });
}
/** Back to the page, which says what went wrong. */
function away(site: string, to: string, why: string): Response {
  const url = new URL(to, site);
  url.searchParams.set('login', why);
  return new Response(null, { status: 302, headers: { location: url.href, 'cache-control': 'no-store' } });
}
