import type { NextRequest } from 'next/server';
import { fail, reply } from '@/engine/http';
import { hear } from '@/engine/pay';
import { store } from '@/engine/store';

/** Razorpay tells us that something was paid or went back. */
export function POST(req: NextRequest): Promise<Response> {
  return reply(req, async () => ((await hear(store(), await req.text(), req.headers.get('x-razorpay-signature') ?? '')) ? Response.json({}) : fail(401, 'This is not from Razorpay.')));
}
