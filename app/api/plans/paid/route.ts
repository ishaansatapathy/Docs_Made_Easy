import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { allow, fail, personOf, reply } from '@/engine/http';
import { roomOf, selling, settle } from '@/engine/pay';
import { store } from '@/engine/store';

/** The person has come back from paying. We ask Razorpay how it went. id: the payment they want to know about. */
export function POST(req: NextRequest): Promise<Response> {
  return reply(req, async () => {
    const { id } = z.object({ id: z.string().max(64).optional() }).parse(await req.json());
    const who = selling() ? await personOf(req) : undefined;
    if (!who) return fail(401, 'Sign in first.', 'login');
    await allow(req, 'pay');
    await settle(store(), { who });
    const state = id && (await store().people.plans.state(who, id));
    return Response.json({ mine: await roomOf(store(), who), ...(state ? { state } : {}) });
  });
}
