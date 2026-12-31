import type { NextRequest } from 'next/server';
import { fail, reply, siteOf } from '@/engine/http';

/** Tells an app where to get a pass for /mcp: from us. https://www.rfc-editor.org/rfc/rfc9728 */
export function GET(req: NextRequest, ctx: RouteContext<'/.well-known/oauth-protected-resource/[[...path]]'>): Promise<Response> {
  return reply(req, async () => {
    const path = (await ctx.params).path?.join('/') ?? 'mcp';
    if (path !== 'mcp') return fail(404, 'There is nothing here.');
    const site = siteOf(req);
    return Response.json({ resource: `${site}/mcp`, resource_name: 'Docs Made Easy', authorization_servers: [site], bearer_methods_supported: ['header'], resource_documentation: `${site}/connect` });
  });
}
