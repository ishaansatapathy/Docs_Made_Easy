// What happens when something goes wrong: a service that is down or hangs, a full server, a broken file, a lost disk.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import type { Ai } from '../engine/ai';
import { open } from './open';

const folder = mkdtempSync(join(tmpdir(), 'reliable-'));
Object.assign(process.env, { ENGINE_DATA: folder });
const { ai, AiError, LONGEST } = await import('../engine/ai');
const { copy } = await import('../engine/backup');
const { courseOf } = await import('../engine/course');
const { load, start } = await import('../engine/jobs');
const { Breaker } = await import('../engine/limits');
const { hash, Store } = await import('../engine/store');
const { recording } = await import('../engine/voice');

const store = await open(join(folder, 'docs.db'));
after(() => {
  store.close();
  rmSync(folder, { recursive: true, force: true });
});
const busy = (e: unknown): boolean => e instanceof AiError && e.kind === 'busy';
const question = { system: 's', turns: [{ who: 'person' as const, text: 'x' }], shape: {} };

test('a service that is down is left alone for a while, then one request tries again', () => {
  const b = new Breaker(3, 1000);
  for (let i = 0; i < 2; i++) b.failed('x', 0);
  assert.equal(b.open('x', 1), false);
  b.failed('x', 0);
  assert.deepEqual([b.open('x', 999), b.open('y', 999)], [true, false]);
  assert.deepEqual([b.open('x', 1000), b.open('x', 1001)], [false, true], 'only one tries');
  b.worked('x');
  assert.equal(b.open('x', 1002), false);
});
test('an AI that never answers is given up, and does not hold its place forever', async () => {
  const [was, real] = [LONGEST.net, globalThis.fetch];
  LONGEST.net = 60;
  let asked = 0;
  globalThis.fetch = ((_: string, { signal }: RequestInit) => {
    asked++;
    return new Promise((_ok, no) => signal!.addEventListener('abort', () => no(signal!.reason as Error)));
  }) as typeof fetch;
  // The timer of AbortSignal.timeout alone does not keep a test alive.
  const alive = setInterval(() => undefined, 20);
  try {
    const slow = ai('openai', 'key-that-hangs', 'gpt-6');
    for (let i = 0; i < 4; i++) await assert.rejects(slow.ask(question), (e) => busy(e) && /took too long/.test((e as Error).message));
    await assert.rejects(slow.ask(question), busy);
    assert.equal(asked, 4, 'after four times it is not even asked');
  } finally {
    clearInterval(alive);
    [LONGEST.net, globalThis.fetch] = [was, real];
  }
});
test('a running server whose code has changed gets the new tables, and keeps its database', async () => {
  const { store: the } = await import('../engine/store');
  const place = globalThis as { docsStore?: unknown };
  const was = place.docsStore;
  Object.assign(process.env, { DATABASE_URL: 'postgres://nobody@127.0.0.1:1/none' });
  try {
    place.docsStore = { copies: true };
    const now = the();
    assert.equal(now.copies, true, 'still the file');
    assert.equal(the(), now, 'only once');
    assert.deepEqual(await now.people.plans.room('p:nobody', true), { used: 0, total: 1, open: false });
    await now.close();
  } finally {
    delete process.env.DATABASE_URL;
    place.docsStore = was;
  }
});
test('a course is worked out once for all who open it, and again when the docs have changed', async () => {
  const doc = { id: 'k', url: 'https://example.com/docs', title: 'Kettle', from: 'menu', state: 'ready' as const, total: 1, done: 1, checked: 1000 };
  const lesson = (id: string, chapter: number) => ({ id, doc: 'k', chapter, nr: 1, title: id, page: 'p', kind: 'idea' as const, words: 9, hash: hash(id), refs: [], part: 1, parts: 1 });
  await store.saveDoc(doc);
  await store.saveMap('k', [{ nr: 1, title: 'One' }, { nr: 2, title: 'Two' }], [lesson('a', 1), lesson('b', 2)]);
  let reads = 0;
  const sections = store.sections.bind(store);
  store.sections = (id) => (reads++, sections(id));
  const all = await Promise.all(Array.from({ length: 20 }, () => courseOf(store, doc, 'reader-a')));
  assert.equal(reads, 1);
  assert.deepEqual(all[0]!.chapters.map((c) => c.lessons.map((l) => l.id)), [['a'], ['b']]);
  await store.saveTalk({ lesson: 'a', lang: 'en', style: 'story', hash: hash('a'), state: 'ready', model: 'x', made: 1, talk: {} });
  assert.deepEqual((await courseOf(store, doc, 'reader-a')).chapters[0]!.lessons[0]!.ready, ['story-en'], 'a new lesson is seen at once');
  assert.equal(reads, 1);
  await store.saveMap('k', [{ nr: 1, title: 'One' }], [lesson('c', 1)]);
  assert.deepEqual((await courseOf(store, { ...doc, checked: 2000 }, '')).chapters.map((c) => c.lessons.map((l) => l.id)), [['c']]);
  assert.equal(reads, 2);
});
test('a recording is read in parts, and only a real name opens a file', async () => {
  mkdirSync(join(folder, 'voice'), { recursive: true });
  writeFileSync(join(folder, 'voice', '00112233445566aa.mp3'), Buffer.from('0123456789'));
  const part = async (...want: [string, string]): Promise<[string, number, number]> => {
    const got = (await recording('00112233445566aa.mp3', want))!;
    return [Buffer.from(got.data).toString(), got.from, got.size];
  };
  assert.deepEqual(await part('2', '4'), ['234', 2, 10]);
  assert.deepEqual(await part('7', ''), ['789', 7, 10]);
  assert.deepEqual(await part('', '3'), ['789', 7, 10]);
  assert.deepEqual(await part('8', '99'), ['89', 8, 10]);
  assert.deepEqual(await part('20', ''), ['', 20, 10]);
  assert.equal(Buffer.from((await recording('00112233445566aa.mp3'))!.data).toString(), '0123456789');
  for (const name of ['../docs.db', '00112233445566aa.json', 'ffffffffffffffff.mp3']) assert.equal(await recording(name), undefined);
});
// A server makes its own copies.
test('a copy can take the place of the lost data, and old copies go', { skip: process.env.TEST_DB === 'server' }, async () => {
  const to = join(folder, 'copies');
  for (let d = 1; d <= 9; d++) await copy(store, to, `2026-01-0${d}`);
  const { file, voices } = await copy(store, to, '2026-01-09');
  assert.equal(voices, 0, 'recordings are copied once');
  assert.deepEqual(readdirSync(to).filter((f) => f.endsWith('.db')).length, 7);
  assert.deepEqual(readdirSync(join(to, 'voice')), ['00112233445566aa.mp3']);
  const again = new Store(file!);
  try {
    assert.equal((await again.talk('a', 'en', 'story'))!.state, 'ready');
    assert.equal(await again.works(), true);
  } finally {
    again.close();
  }
});
test('whoever watches the server sees how full it is', async () => {
  const go = start('l1 story en', () => new Promise((r) => setTimeout(r, 5)));
  assert.deepEqual(load().write, { running: 1, waiting: 0 });
  await go;
  assert.deepEqual(load().write, { running: 0, waiting: 0 });
});
test('we hear about trouble once, and again only after some hours', async () => {
  const { look } = await import('../engine/alert');
  const s = await open(join(folder, 'alert.db'));
  const [was, now] = [{ said: new Map<string, number>() }, Date.now()];
  assert.deepEqual(await look(s, was, now), []);
  await s.count('error', 6, 'GET /api/docs');
  assert.match((await look(s, was, now + 1000)).join(), /^6 errors .* GET \/api\/docs/);
  assert.deepEqual(await look(s, was, now + 2000), [], 'no new ones');
  process.env.VOICE_PER_DAY = '100';
  await s.count('voice credits', 81);
  assert.match((await look(s, was, now + 3000)).join(), /^81 of 100 voice credits/);
  assert.deepEqual(await look(s, was, now + 4000), []);
  await s.close();
  assert.match((await look(s, was, now + 5000)).join(), /database does not answer/);
  assert.deepEqual(await look(s, was, now + 6000), []);
  assert.equal((await look(s, was, now + 7 * 3600_000)).length, 1);
});
