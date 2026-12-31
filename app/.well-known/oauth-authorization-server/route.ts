import type { NextRequest } from 'next/server';
import { reply, siteOf } from '@/engine/http';

/** Tells an app how to get a pass from us. https://www.rfc-editor.org/rfc/rfc8414 */
export function GET(req: NextRequest): Promise<Response> {
  return reply(req, async () => {
    const site = siteOf(req);
    return Response.json({
      issuer: site, authorization_endpoint: `${site}/connect`, token_endpoint: `${site}/api/connect/token`, registration_endpoint: `${site}/api/connect/register`, service_documentation: `${site}/connect`,
      response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'], code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'], authorization_response_iss_parameter_supported: true,
    });
  });
}
