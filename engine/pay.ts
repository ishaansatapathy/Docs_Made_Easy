// Buying more docs, with Razorpay. The person pays on a page of Razorpay and comes back. No script of theirs runs on our pages, where the AI keys are, and we never see a card.
// Nobody is believed that something was paid, not even the address they come back with: we always ask Razorpay ourselves.
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { PLANS, type PlanId, type Room } from '../lib/plans';
import { PlanError } from './plans';
import type { Store } from './store';

/** With the keys of Razorpay the free docs have an end. Without them everything is free, and nothing is counted. */
export const selling = (): boolean => !!(process.env.RAZORPAY_ID && process.env.RAZORPAY_SECRET);
/** Their test keys: everything works, but the money is not real. */
export const testing = (): boolean => !process.env.RAZORPAY_ID?.startsWith('rzp_live_');

/** So long the page of a payment stays open, in seconds. Whoever clicks again before gets the same page. */
const LASTS = 24 * 3600;
const Link = z.object({ id: z.string().min(1).max(64), short_url: z.string().max(500).default(''), status: z.string(), amount: z.number(), amount_paid: z.number().default(0), currency: z.string().default('INR'), payments: z.array(z.object({ payment_id: z.string() })).nullish() });
type Link = z.infer<typeof Link>;

/** test: another address, for a Razorpay that a test plays. */
async function ask(path: string, body?: object): Promise<Link> {
  const base = (process.env.ENGINE_ALLOW_LOCAL ? process.env.PAY_TEST : undefined) ?? 'https://api.razorpay.com/v1';
  try {
    const res = await fetch(`${base}/${path}`, {
      method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(10_000), ...(body ? { body: JSON.stringify(body) } : {}),
      headers: { authorization: `Basic ${Buffer.from(`${process.env.RAZORPAY_ID}:${process.env.RAZORPAY_SECRET}`).toString('base64')}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`${res.status} ${text.slice(0, 300)}`);
    return Link.parse(JSON.parse(text));
  } catch (e) {
    console.error('[engine] razorpay', path.split('/')[0], (e as Error).message);
    throw new PlanError('Paying does not work right now. Nothing was charged. Try again in a few minutes.', 'pay');
  }
}

/** Makes the page where this plan is paid, and gives back its address. */
export async function buy(store: Store, who: string, plan: PlanId, site: string, now = Date.now()): Promise<string> {
  const { plans } = store.people;
  await settle(store, { who }, now);
  const old = (await plans.open({ who }, testing(), now)).find((p) => p.plan === plan && p.paise === PLANS[plan].rupees * 100 && p.made > now - (LASTS - 3600) * 1000);
  if (old) return old.link;
  const { docs, rupees } = PLANS[plan];
  const made = await ask('payment_links', {
    amount: rupees * 100, currency: 'INR', accept_partial: false, description: `Docs Made Easy: lessons from ${docs} more docs`, reference_id: randomUUID(), expire_by: Math.floor(now / 1000) + LASTS,
    notify: { sms: false, email: false }, reminder_enable: false, notes: { plan }, callback_url: `${site}/pricing`, callback_method: 'get',
  });
  if (!/^https:\/\//.test(made.short_url)) throw new PlanError('Paying does not work right now. Nothing was charged. Try again in a few minutes.', 'pay');
  await plans.begin(who, plan, { id: made.id, link: made.short_url, test: testing() }, now);
  return made.short_url;
}
/** Asks Razorpay how the payments ended that have begun. */
export async function settle(store: Store, of: { who: string } | { id: string }, now = Date.now()): Promise<void> {
  const { plans } = store.people;
  await Promise.all((await plans.open(of, testing(), now)).map(async (p) => {
    const is = await ask(`payment_links/${encodeURIComponent(p.id)}`);
    if (is.status === 'paid' && is.amount_paid >= p.paise && is.currency === 'INR') {
      if (await plans.paid(p.id, is.payments?.[0]?.payment_id ?? '', now)) await store.count('docs sold', p.size, `${p.plan}${p.test ? ' test' : ''}`);
    } else if (is.status === 'expired' || is.status === 'cancelled') await plans.over(p.id);
  }));
}
export const roomOf = (store: Store, who: string): Promise<Room> => store.people.plans.room(who, testing());

const News = z.object({
  event: z.string(),
  payload: z.object({
    payment_link: z.object({ entity: z.object({ id: z.string() }) }).optional(),
    payment: z.object({ entity: z.object({ id: z.string(), amount: z.number(), amount_refunded: z.number().nullish() }) }).optional(),
  }),
});
/** Razorpay calls us when something was paid or went back, also if the person never returns. False: it was not Razorpay. */
export async function hear(store: Store, raw: string, signature: string): Promise<boolean> {
  const secret = process.env.RAZORPAY_HOOK;
  if (!secret) return false;
  const [mine, theirs] = [createHmac('sha256', secret).update(raw).digest('hex'), signature].map((s) => Buffer.from(s!));
  if (mine!.length !== theirs!.length || !timingSafeEqual(mine!, theirs!)) return false;
  const { event, payload } = News.parse(JSON.parse(raw));
  if (event === 'payment_link.paid' && payload.payment_link) await settle(store, { id: payload.payment_link.entity.id });
  const back = payload.payment?.entity;
  if (event === 'refund.processed' && back && (back.amount_refunded ?? 0) >= back.amount) await store.people.plans.refunded(back.id);
  return true;
}
