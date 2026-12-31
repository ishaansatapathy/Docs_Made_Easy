import { after } from 'next/server';
import { OAuthError, OAuthErrorCode, requireBearerAuth } from '@modelcontextprotocol/server';
import type { NextRequest } from 'next/server';
import { siteOf } from '@/engine/http';
import { callsItself, SOME_APP } from '@/engine/passes';
import { store } from '@/engine/store';
import { connector } from '@/engine/tools';

const tools = connector((work) => after(() => work));

/** With its first message a program says its name. Then the person sees "Claude Code", and not only "an app". */
async function greet(req: NextRequest, line: string): Promise<string | undefined> {
  if (req.method !== 'POST' || Number(req.headers.get('content-length') ?? 1e9) > 20_000) return undefined;
  const hello = await req.clone().json().catch(() => undefined) as { params?: { clientInfo?: { name?: string }; _meta?: Record<string, { name?: string } | undefined> } } | undefined;
  // The newer protocol has no first message. There the name comes with every one.
  const name = callsItself(String((hello?.params?.clientInfo ?? hello?.params?._meta?.['io.modelcontextprotocol/clientInfo'])?.name ?? ''));
  if (name) await store().people.passes.name(line, name);
  return name;
}
/** The door for Claude, ChatGPT, Codex and other apps. Without a pass they hear where to get one. */
async function answer(req: NextRequest): Promise<Response> {
  const site = siteOf(req);
  // Somebody has opened this address in their browser. No app asks for a page.
  if (req.method === 'GET' && !req.headers.has('authorization') && req.headers.get('accept')?.includes('text/html')) return new Response(null, { status: 302, headers: { location: `${site}/connect`, 'cache-control': 'no-store' } });
  const gate = requireBearerAuth({
    resourceMetadataUrl: `${site}/.well-known/oauth-protected-resource/mcp`,
    verifier: { verifyAccessToken: async (token) => {
      const pass = await store().people.passes.holder(token);
      if (!pass) throw new OAuthError(OAuthErrorCode.InvalidToken, 'This pass does not work any more.');
      const app = (pass.app === SOME_APP && (await greet(req, pass.line))) || pass.app;
      return { token, clientId: pass.client, scopes: [], expiresAt: Math.floor(pass.ends / 1000), extra: { who: pass.who, app, site } };
    } },
  });
  const pass = await gate(req);
  return pass instanceof Response ? pass : tools.fetch(req, { authInfo: pass });
}
export { answer as DELETE, answer as GET, answer as POST };
