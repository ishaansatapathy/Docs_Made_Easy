import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { allow, fail, personOf, reply, siteOf } from '@/engine/http';
import { buy, roomOf, selling, testing } from '@/engine/pay';
import { store } from '@/engine/store';
import { PLAN_IDS, type Selling } from '@/lib/plans';

/** Whether one can buy docs here, and how many the person has. */
export function GET(req: NextRequest): Promise<Response> {
  return reply(req, async () => {
    const who = selling() ? await personOf(req) : undefined;
    return Response.json({ on: selling(), test: selling() && testing(), ...(who ? { mine: await roomOf(store(), who) } : {}) } satisfies Selling, { headers: { 'cache-control': 'private, no-store' } });
  });
}
/** Begins to buy. Gives back the page of Razorpay where it is paid. */
export function POST(req: NextRequest): Promise<Response> {
  return reply(req, async () => {
    const { plan } = z.object({ plan: z.enum(PLAN_IDS) }).parse(await req.json());
    if (!selling()) return fail(422, 'This is not open yet.');
    const who = await personOf(req);
    if (!who) return fail(401, 'Sign in first, so that your docs find you.', 'login');
    await allow(req, 'pay');
    return Response.json({ url: await buy(store(), who, plan, siteOf(req)) });
  });
}
