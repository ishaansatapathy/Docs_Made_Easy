import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { fail, personOf, reply, siteOf } from '@/engine/http';
import { appOf, Ask, callsItself } from '@/engine/passes';
import { store } from '@/engine/store';

/** The person has said yes or no to an app. Gives back where their browser goes with the answer. */
export function POST(req: NextRequest): Promise<Response> {
  return reply(req, async () => {
    const { yes, ask } = z.object({ yes: z.boolean(), ask: Ask }).parse(await req.json());
    const app = appOf(ask.redirect_uri);
    if (!app) return fail(400, 'We do not know this app.');
    const who = await personOf(req);
    if (!who) return fail(401, 'Sign in first.', 'login');
    const to = new URL(ask.redirect_uri);
    if (yes) to.searchParams.set('code', await store().people.passes.allow({ who, app: (app.local && callsItself(ask.client_id)) || app.name, client: ask.client_id, home: ask.redirect_uri, proof: ask.code_challenge }));
    else to.searchParams.set('error', 'access_denied');
    if (ask.state) to.searchParams.set('state', ask.state);
    to.searchParams.set('iss', siteOf(req));
    return Response.json({ to: to.href }, { headers: { 'cache-control': 'no-store' } });
  });
}
/** Takes the yes back. */
export function DELETE(req: NextRequest): Promise<Response> {
  return reply(req, async () => {
    const who = await personOf(req);
    if (!who) return fail(401, 'Sign in first.', 'login');
    await store().people.passes.cut(who, z.string().max(60).parse(req.nextUrl.searchParams.get('app')));
    return Response.json({});
  });
}
