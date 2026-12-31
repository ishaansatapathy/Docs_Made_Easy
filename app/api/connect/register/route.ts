import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { reply } from '@/engine/http';
import { appOf, clientId } from '@/engine/passes';

const App = z.object({ redirect_uris: z.array(z.string().max(500)).min(1).max(10), client_name: z.string().max(200).optional() });

/** An app says hello and gets a number. We keep nothing about it: what counts is where the answer goes, and that is checked every time. https://www.rfc-editor.org/rfc/rfc7591 */
export function POST(req: NextRequest): Promise<Response> {
  return reply(req, async () => {
    const app = App.parse(await req.json());
    if (!app.redirect_uris.every(appOf)) return Response.json({ error: 'invalid_redirect_uri', error_description: 'Only Claude, ChatGPT and apps on the own computer can connect.' }, { status: 400 });
    return Response.json({ ...app, client_id: clientId(app.client_name), client_id_issued_at: Math.floor(Date.now() / 1000), token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] }, { status: 201, headers: { 'cache-control': 'no-store' } });
  });
}
