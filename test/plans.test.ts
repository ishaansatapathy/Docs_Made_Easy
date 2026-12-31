// One docs is free and more are bought, against a Razorpay that this test plays.
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { open, type Kind } from './open';

interface Page { id: string; short_url: string; status: string; amount: number; amount_paid: number; currency: string; payments: { payment_id: string }[] | null }
const pages = new Map<string, Page>();
const asked: Record<string, unknown>[] = [];
let down = false;
const server = createServer(async (req, res) => {
  let text = '';
  for await (const part of req) text += part;
  const say = (status: number, o: unknown): void => void res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(o));
  if (down) return say(500, { error: { description: 'down' } });
  if (req.headers.authorization !== `Basic ${Buffer.from('rzp_test_1:secret').toString('base64')}`) return say(401, {});
  if (req.method === 'GET') return say(pages.has(req.url!.split('/').at(-1)!) ? 200 : 404, pages.get(req.url!.split('/').at(-1)!) ?? {});
  const body = JSON.parse(text) as { amount: number };
  asked.push(body);
  const id = `plink_${pages.size + 1}`;
  pages.set(id, { id, short_url: `https://rzp.example/${id}`, status: 'created', amount: body.amount, amount_paid: 0, currency: 'INR', payments: null });
  say(200, pages.get(id));
});
await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
const folder = mkdtempSync(join(tmpdir(), 'plans-'));
Object.assign(process.env, { ENGINE_DATA: folder, ENGINE_ALLOW_LOCAL: '1', PAY_TEST: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, RAZORPAY_ID: 'rzp_test_1', RAZORPAY_SECRET: 'secret', RAZORPAY_HOOK: 'hook' });
const { buy, hear, roomOf, selling, settle, testing } = await import('../engine/pay');
const { PlanError } = await import('../engine/plans');
const stores = await Promise.all((process.env.TEST_DB === 'server' ? ['server'] : ['file', 'server'] as const).map(async (kind) => ({ kind, store: await open(join(folder, 'docs.db'), kind as Kind) })));
after(async () => {
  server.close();
  await Promise.all(stores.map((s) => s.store.close()));
  rmSync(folder, { recursive: true, force: true });
});
/** Somebody pays on the page of Razorpay. */
const pay = (id: string, what: Partial<Page> = {}): void => void Object.assign(pages.get(id)!, { status: 'paid', amount_paid: pages.get(id)!.amount, payments: [{ payment_id: `pay_${id}` }], ...what });
const idOf = (link: string): string => link.split('/').at(-1)!;
const SITE = 'http://localhost:5180';
const HOUR = 3600_000;

for (const { kind, store } of stores) {
  const { people } = store;
  const { plans } = people;
  const person = async (sub: string): Promise<string> => (await people.enter({ company: 'google', sub, name: sub, email: `${sub}@gmail.com`, proven: true })).id;
  const it = (name: string, work: () => Promise<void>): void => void test(`${kind}: ${name}`, work);

  it('one docs is free, and stays free', async () => {
    const who = await person('anna');
    await plans.check(who, 'a', true);
    assert.deepEqual(await roomOf(store, who), { used: 0, total: 1, open: false }, 'asking takes nothing');
    assert.ok(await plans.take(who, 'a', true));
    assert.ok(await plans.take(who, 'a', true), 'the second lesson of the same docs');
    await plans.check(who, 'a', true);
    await assert.rejects(plans.check(who, 'b', true), (e) => e instanceof PlanError && e.kind === 'plan');
    assert.equal(await plans.take(who, 'b', true), false);
    assert.deepEqual(await roomOf(store, who), { used: 1, total: 1, open: false });
  });
  it('ten at the same moment get only one place', async () => {
    const who = await person('bert');
    const got = await Promise.all(Array.from({ length: 10 }, (_, i) => plans.take(who, `d${i}`, true)));
    assert.equal(got.filter(Boolean).length, 1);
  });
  it('somebody pays and gets the docs, once', async () => {
    const [who, other] = [await person('cora'), await person('dora')];
    const link = await buy(store, who, 'five', SITE);
    assert.deepEqual([asked.at(-1)!.amount, asked.at(-1)!.currency, asked.at(-1)!.callback_url], [9900, 'INR', `${SITE}/pricing`]);
    assert.ok(!['cora', who].some((x) => JSON.stringify(asked.at(-1)).includes(x)), 'Razorpay learns nothing about the person from us');
    assert.equal(await buy(store, who, 'five', SITE), link, 'a second click opens the same page');
    assert.notEqual(await buy(store, who, 'ten', SITE), link);
    await settle(store, { who });
    assert.deepEqual(await roomOf(store, who), { used: 0, total: 1, open: true }, 'coming back is not paying');
    pay(idOf(link));
    await settle(store, { who: other });
    assert.equal((await roomOf(store, who)).total, 1);
    await Promise.all([settle(store, { who }), settle(store, { who })]);
    assert.equal((await roomOf(store, who)).total, 6);
    assert.equal((await roomOf(store, other)).total, 1);
    assert.deepEqual([await plans.state(who, idOf(link)), await plans.state(other, idOf(link))], ['paid', undefined]);
    assert.notEqual(await buy(store, who, 'five', SITE), link, 'what is paid is not opened again');
  });
  it('too little money, a page that has ended and play money count nothing', async () => {
    const who = await person('emil');
    const one = idOf(await buy(store, who, 'five', SITE));
    pay(one, { amount_paid: 100 });
    await settle(store, { who });
    assert.equal((await roomOf(store, who)).total, 1);
    pay(one, { status: 'expired' });
    await settle(store, { who });
    assert.deepEqual(await roomOf(store, who), { used: 0, total: 1, open: false });
    pay(idOf(await buy(store, who, 'ten', SITE)));
    await settle(store, { who });
    assert.deepEqual([(await plans.room(who, true)).total, (await plans.room(who, false)).total], [11, 1]);
    await plans.give(who, 50, 'gift-1');
    assert.deepEqual([(await plans.room(who, true)).total, (await plans.room(who, false)).total], [61, 51]);
  });
  it('Razorpay calls us, also when it was refunded', async () => {
    const who = await person('finn');
    const id = idOf(await buy(store, who, 'fifteen', SITE));
    pay(id);
    const say = (event: string, payload: object, secret = 'hook'): Promise<boolean> => {
      const raw = JSON.stringify({ event, payload });
      return hear(store, raw, createHmac('sha256', secret).update(raw).digest('hex'));
    };
    const link = { payment_link: { entity: { id } } };
    assert.equal(await say('payment_link.paid', link, 'wrong'), false);
    assert.equal((await roomOf(store, who)).total, 1);
    assert.equal(await say('payment_link.paid', link), true);
    assert.equal(await say('payment_link.paid', link), true, 'they say it more than once');
    assert.equal((await roomOf(store, who)).total, 16);
    const back = (sum: number) => say('refund.processed', { payment: { entity: { id: `pay_${id}`, amount: 24900, amount_refunded: sum } } });
    await back(100);
    assert.equal((await roomOf(store, who)).total, 16);
    await back(24900);
    assert.equal((await roomOf(store, who)).total, 1);
    assert.equal(await say('payment.failed', {}), true);
    assert.equal(await say('payment_link.paid', { payment_link: { entity: { id: 'plink_of_somebody_else' } } }), true);
  });
  it('if Razorpay is down nobody pays, and nothing is lost', async () => {
    const who = await person('gina');
    const id = idOf(await buy(store, who, 'five', SITE));
    pay(id);
    down = true;
    try {
      await assert.rejects(buy(store, who, 'ten', SITE), (e) => e instanceof PlanError && e.kind === 'pay');
      await assert.rejects(settle(store, { who }));
    } finally {
      down = false;
    }
    await settle(store, { who });
    assert.equal((await roomOf(store, who)).total, 6);
  });
  it('an old page is not opened again', async () => {
    const who = await person('hugo');
    const now = Date.now();
    const link = await buy(store, who, 'five', SITE, now - 23.5 * HOUR);
    assert.notEqual(await buy(store, who, 'five', SITE, now), link);
  });
  it('a deleted account leaves only the sum in the books', async () => {
    const who = await person('ida');
    pay(idOf(await buy(store, who, 'five', SITE)));
    await settle(store, { who });
    await plans.take(who, 'a', true);
    await people.remove(who);
    assert.deepEqual(await roomOf(store, who), { used: 0, total: 1, open: false });
  });
}
test('without keys nothing is sold, and only live keys mean real money', () => {
  assert.deepEqual([selling(), testing()], [true, true]);
  process.env.RAZORPAY_ID = 'rzp_live_1';
  assert.equal(testing(), false);
  delete process.env.RAZORPAY_SECRET;
  assert.equal(selling(), false);
});
