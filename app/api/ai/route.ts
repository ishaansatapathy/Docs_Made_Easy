import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { AiError, COMPANIES, isCompany, models, ours } from '@/engine/ai';
import { allow, LOCAL, reply } from '@/engine/http';

/** Which AIs a person can choose, and whether there is a key of ours. */
export function GET(req: NextRequest): Promise<Response> {
  return reply(req, async () => Response.json({
    ours: !!ours(),
    companies: Object.entries(COMPANIES).filter(([id]) => id !== 'ollama' || LOCAL).map(([id, c]) => ({ id, name: c.name, model: c.model })),
  }));
}
/** Tries a key. It comes in a header and is not kept. */
export function POST(req: NextRequest): Promise<Response> {
  return reply(req, async () => {
    const { company } = z.object({ company: z.string() }).parse(await req.json());
    if (!isCompany(company) || (company === 'ollama' && !LOCAL)) throw new AiError('We do not know this AI.', 'key');
    await allow(req, 'key');
    return Response.json({ models: await models(company, req.headers.get('x-ai-key') ?? '') });
  });
}
