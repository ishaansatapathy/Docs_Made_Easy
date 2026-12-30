import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { MOST, stack } from '@/engine/diagram';
import { reply } from '@/engine/http';

const Tools = z.array(z.string().trim().min(1).max(40)).min(1).max(MOST);
/** Draws the tools that somebody types on the first page, each with its original symbol. No AI is asked. */
export function GET(req: NextRequest): Promise<Response> {
  return reply(req, async () => Response.json(stack(Tools.parse(req.nextUrl.searchParams.getAll('tool'))), { headers: { 'cache-control': 'public, max-age=3600' } }));
}
