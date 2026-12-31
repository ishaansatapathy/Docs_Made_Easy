import type { NextRequest } from 'next/server';
import { reply, siteOf } from '@/engine/http';
import { store } from '@/engine/store';

const no = (error: string): Response => Response.json({ error }, { status: 400, headers: { 'cache-control': 'no-store' } });

/** An app changes its code, or its old pass, for a new pass. */
export function POST(req: NextRequest): Promise<Response> {
  return reply(req, async () => {
    const form = new URLSearchParams(await req.text());
    const get = (name: string): string => form.get(name) ?? '';
    // A pass is only for one place.
    if (form.has('resource') && get('resource').replace(/\/$/, '') !== `${siteOf(req)}/mcp`) return no('invalid_target');
    const { passes } = store().people;
    const kind = get('grant_type');
    if (kind !== 'authorization_code' && kind !== 'refresh_token') return no('unsupported_grant_type');
    const pass = kind === 'refresh_token' ? await passes.renew(get('refresh_token'), get('client_id')) : await passes.trade(get('code'), { client: get('client_id'), home: get('redirect_uri'), word: get('code_verifier') });
    if (!pass) return no('invalid_grant');
    return Response.json({ access_token: pass.work, token_type: 'Bearer', expires_in: pass.seconds, refresh_token: pass.renew }, { headers: { 'cache-control': 'no-store' } });
  });
}
