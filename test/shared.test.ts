// What is written once for everybody, and what is not: links, lessons, answers. And how much work one visitor may start.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { Ai, Company } from '../engine/ai';
import type { Problem } from '../engine/check';
import type { Written } from '../engine/write';
import { open } from './open';

process.env.ENGINE_ALLOW_LOCAL = '1';
const { answerId, answered, same } = await import('../engine/doubt');
const { begin } = await import('../engine/ingest');
const { running, start } = await import('../engine/jobs');
const { Recent, take, TooMuch, visitor } = await import('../engine/limits');
const { stats } = await import('../engine/stats');
const { hash, linkName, Store } = await import('../engine/store');
const { good, teach, trusted, written } = await import('../engine/write');

const DAY = 24 * 3600_000;
const filler = (mark: string): string => `Kettle ${mark} ${Array.from({ length: 110 }, (_, i) => ['keeps', 'the', 'water', 'moving', 'while', 'a', 'small', 'sensor', 'reads', 'it'][i % 10]).join(' ')}.`;
const pages: Record<string, string> = Object.fromEntries(['', 'install', 'heating', 'safety', 'lid', 'options', 'cups'].map((p) => [p, filler(`zq${p || 'home'}`)]));
const down = new Set<string>();
let asked = 0;
const server = createServer((req, res) => {
  const path = /^\/docs\/([\w-]*)\/?(\?.*)?$/.exec(req.url ?? '')?.[1];
  asked++;
  if (path === undefined || !(path in pages) || down.has(path)) return void res.writeHead(path !== undefined && down.has(path) ? 500 : 404, { 'content-type': 'text/html' }).end('<h1>Not here</h1>');
  const etag = `"${hash(pages[path]!)}"`;
  if (req.headers['if-none-match'] === etag) return void res.writeHead(304).end();
  const name = (p: string): string => (p ? p[0]!.toUpperCase() + p.slice(1) : 'Kettle');
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', etag }).end(`<!doctype html><html><head><title>${name(path)} | Kettle</title></head><body><nav class="sidebar"><ul>${Object.keys(pages).map((p) => `<li><a href="/docs/${p}">${name(p)}</a></li>`).join('')}</ul></nav><main><article><h1>${name(path)}</h1><p>${pages[path]}</p><p>Was this page helpful?</p></article></main></body></html>`);
});
const folder = mkdtempSync(join(tmpdir(), 'shared-'));
const store = await open(join(folder, 'docs.db'));
let site = '';
let doc = '';
before(async () => {
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const { id, go } = await begin(store, { link: `${site}/docs/heating` });
  await go!();
  doc = id;
});
after(() => {
  server.close();
  store.close();
  rmSync(folder, { recursive: true, force: true });
});
const old = async (): Promise<void> => store.saveDoc({ ...(await store.doc(doc))!, checked: Date.now() - 2 * DAY });
const wordsOf = async (): Promise<string> => JSON.stringify(await store.sections(doc));
const quiet = async (work: () => Promise<void>): Promise<string> => {
  const [log, said] = [console.error, [] as string[]];
  console.error = (...a: unknown[]) => void said.push(a.join(' '));
  try {
    await work();
  } finally {
    console.error = log;
  }
  return said.join('\n');
};

test('all ways to write a link lead to the saved docs, without a look at the website', async () => {
  asked = 0;
  for (const l of [`${site}/docs/heating`, `${site}/docs/heating/#loop`, `${site}/docs/heating?utm_source=mail`, `${site}/docs/lid`, `${site}/docs/lid/`]) assert.deepEqual(await begin(store, { link: l }, () => assert.fail('nothing new is read')), { id: doc }, l);
  assert.equal(asked, 0);
  assert.equal(linkName('https://www.Example.com/Docs/index.html?b=2&utm_medium=x&a=1#top'), 'example.com/Docs?a=1&b=2');
  assert.notEqual(linkName('https://example.com/docs?v=1'), linkName('https://example.com/docs?v=2'));
  await assert.rejects(begin(store, { link: `${site}/docs/unknown` }, () => { throw new TooMuch(60); }), TooMuch);
});
test('old docs open at once, and only what has changed is read behind the scenes', async () => {
  await old();
  const was = await store.lessons(doc);
  pages['lid'] = filler('zqnewlid');
  const [one, two] = await Promise.all([begin(store, { link: `${site}/docs/` }), begin(store, { link: `${site}/docs/lid` })]);
  assert.equal((await store.doc(doc))!.state, 'ready');
  await Promise.all([one.go!(), two.go!()]);
  const all = await wordsOf();
  assert.ok(all.includes('zqnewlid') && !all.includes('zqlid') && !all.includes('helpful'), 'also the line that stands on every page stays out');
  const now = await store.lessons(doc);
  assert.equal(now.filter((l) => !was.some((w) => w.id === l.id && w.hash === l.hash)).length, 1, 'only one lesson has to be written again');
  assert.equal((await begin(store, { link: `${site}/docs/` })).go, undefined);
});
test('docs stay as they are if their website is broken', async () => {
  const was = await wordsOf();
  down.add('safety');
  await old();
  await (await begin(store, { link: `${site}/docs/` })).go!();
  assert.equal(await wordsOf(), was, 'one page that cannot be reached');
  Object.keys(pages).forEach((p) => down.add(p));
  await old();
  assert.match(await quiet((await begin(store, { link: `${site}/docs/` })).go!), /could not be refreshed/);
  down.clear();
  const now = (await store.doc(doc))!;
  assert.deepEqual([now.state, await wordsOf()], ['ready', was]);
  assert.ok(Date.now() - now.checked > DAY - 3700_000, 'it is tried again in an hour');
});

const ai = (company: Company, model: string): Ai => ({ company, model, ask: () => assert.fail('no AI here') });
const lesson = (left: Problem[]): Written => ({ title: 'x', lesson: { doc: 'any', style: 'story', steps: [] }, time: [], talk: { title: 'x', steps: [], skipped: [] } as unknown as Written['talk'], pieces: [], left, tries: 1, tokens: { read: 900, wrote: 100 } });
test('only good lessons of known models are for everybody', () => {
  assert.deepEqual([ai('openai', 'gpt-6.2-sol'), ai('google', 'gemini-3.8-flash'), ai('anthropic', 'claude-opus-5-6')].map(trusted), [true, true, true]);
  assert.deepEqual([ai('openai', 'ft:gpt-6:somebody'), ai('google', 'tunedModels/mine'), ai('openrouter', 'claude-opus-5-6'), ai('openrouter', '@preset/mine')].map(trusted), [false, false, false, false]);
  assert.equal(good(lesson([{ what: 'a little long' }, { what: 'On the board: tight', hard: true }])), true);
  assert.equal(good(lesson([{ what: 'a wrong number', hard: true }])), false);
  assert.equal(good(lesson(Array.from({ length: 4 }, () => ({ what: 'weak' })))), false);
});
test('a lesson that failed or is weak is only seen by the one who made it', async () => {
  const [l] = await store.lessons(doc);
  const how = [l!, 'story', 'en'] as const;
  // This AI always answers nonsense, so the lesson fails.
  const bad: Ai = { ...ai('openai', 'gpt-6.2-sol'), ask: async () => ({ text: '', model: 'x', read: 1, wrote: 1 }) };
  assert.equal((await teach(store, l!.id, 'story', 'en', bad, undefined, 'reader-a'))!.state, 'failed');
  assert.equal((await written(store, ...how, 'reader-a'))!.state, 'failed');
  assert.equal(await written(store, ...how, 'reader-b'), undefined);

  const row = { lang: 'en', style: 'story', hash: l!.hash, state: 'ready' as const, model: 'x', made: 1, talk: { ...lesson([]), look: -1 } };
  const drawn = (await import('../engine/layout')).LOOK;
  await store.saveTalk({ ...row, lesson: `reader-a~${l!.id}`, talk: { ...lesson([]), title: 'mine', look: drawn } });
  assert.equal(((await written(store, ...how, 'reader-a'))!.talk as Written).title, 'mine');
  assert.equal(await written(store, ...how, 'reader-b'), undefined);
  assert.deepEqual([(await store.written(doc)).length, (await store.written(doc, 'reader-a')).length, (await store.written(doc, 'reader-b')).length], [0, 1, 0]);
  // As soon as there is one for everybody, everybody gets it. Nothing is written for that.
  await store.saveTalk({ ...row, lesson: l!.id, talk: { ...lesson([]), title: 'ours', look: drawn } });
  for (const r of ['reader-a', 'reader-b', undefined]) assert.equal(((await written(store, ...how, r))!.talk as Written).title, 'ours');
  assert.equal(((await teach(store, l!.id, 'story', 'en', ai('openai', 'gpt-6.2-sol'), undefined, 'reader-b'))!.talk as Written).title, 'ours');
});

test('the same question in other words is found, another question is not', () => {
  const one = same('What is the borrow checker?');
  for (const q of ['what is a borrow checker', 'Please, what is the Borrow Checker ?', "what's the borrow checker", 'Hey, can you explain what is the "borrow" checker???']) assert.equal(same(q), one, q);
  for (const [a, b] of [['what is &str', 'what is str'], ['what is println!', 'what is println'], ['what does ? do', 'what does ! do'], ["what is 'a", 'what is a'], ['is it not safe', 'is it safe'], ['convert a to b', 'convert b to a'], ['how to add a page', 'how to remove a page']] as const) assert.notEqual(same(a), same(b), a);
  assert.ok(same('explain?') && same('?'));
});
test('an answer is shared, as long as the docs say the same', async () => {
  const [l, other] = await store.lessons(doc);
  const ask = (question: string, from = l!, lang: 'en' | 'hi' = 'en') => answerId(store, { question, lesson: from, style: 'story', lang });
  const id = await ask('What does the sensor in the kettle read?');
  assert.equal(await ask('what does a sensor in the kettle read', other!), id, 'from any lesson');
  assert.notEqual(await ask('What does the sensor in the kettle read?', l!, 'hi'), id);
  assert.notEqual(await ask('Why does it need the sensor?'), await ask('Why does it need the sensor?', other!), '"it" is something else in every lesson');
  assert.equal(await answered(store, id, { style: 'story', lang: 'en' }), false);
  const row = { lesson: id, lang: 'en', style: 'story', hash: '', state: 'ready' as const, model: 'x', made: 1 };
  await store.saveTalk({ ...row, talk: lesson([{ what: 'wrong', hard: true }]) });
  assert.equal(await answered(store, id, { style: 'story', lang: 'en' }), false, 'a weak answer is not for everybody');
  await store.saveTalk({ ...row, talk: lesson([]) });
  assert.equal(await answered(store, id, { style: 'story', lang: 'en' }), true);
  Object.keys(pages).forEach((p) => (pages[p] = `${pages[p]} More about the sensor.`));
  await old();
  await (await begin(store, { link: `${site}/docs/` })).go!();
  assert.notEqual(await ask('What does the sensor in the kettle read?'), id, 'the docs have changed');
});

test('a visitor may start only so much, and gets more with the time', () => {
  const now = Date.now();
  for (let i = 0; i < 6; i++) take('1.2.3.4', 'docs', now);
  assert.throws(() => take('1.2.3.4', 'docs', now), (e: unknown) => e instanceof TooMuch && e.seconds > 170 && e.seconds <= 180);
  take('5.6.7.8', 'docs', now);
  take('1.2.3.4', 'write', now);
  take('1.2.3.4', 'docs', now + 181_000);
  assert.throws(() => take('1.2.3.4', 'docs', now + 181_000), TooMuch);
});
test('a visitor cannot hide behind an invented address', () => {
  const who = (list: string): string => visitor(new Headers({ 'x-forwarded-for': list }));
  assert.equal(who('6.6.6.6, 1.2.3.4'), '1.2.3.4');
  assert.equal(who('2a01:db8:1:2:aaaa::1'), who('2a01:db8:1:2:bbbb:1:2:3'));
  assert.notEqual(who('2a01:db8:1:2::1'), who('2a01:db8:1:3::1'));
  // At Railway another line is the sure one. Anywhere else everybody could write it.
  const both = new Headers({ 'x-forwarded-for': '1.2.3.4', 'x-real-ip': '5.6.7.8' });
  assert.equal(visitor(both), '1.2.3.4');
  process.env.RAILWAY_ENVIRONMENT_ID = 'test';
  assert.equal(visitor(both), '5.6.7.8');
  delete process.env.RAILWAY_ENVIRONMENT_ID;
});
test('a full memory forgets what was not used for the longest time', () => {
  const m = new Recent<number>(2);
  m.set('a', 1);
  m.set('b', 2);
  assert.equal(m.get('a'), 1);
  m.set('c', 3);
  assert.deepEqual([m.get('a'), m.get('b'), m.get('c'), m.size], [1, undefined, 3, 2]);
});
test('many lessons at once wait in line, and the same one is written once', async () => {
  let [now, most, done] = [0, 0, 0];
  const work = async (): Promise<void> => {
    most = Math.max(most, ++now);
    await new Promise((r) => setTimeout(r, 5));
    now--;
    done++;
  };
  const all = Array.from({ length: 30 }, (_, i) => start(`l${i} story en`, work));
  assert.equal(start('l0 story en', () => assert.fail('it runs already')), all[0]);
  assert.equal(running('l29 story en')?.doing, 'waiting');
  await Promise.all([...all, start('voice x', async () => { throw new Error('broken'); }).catch(() => undefined)]);
  assert.deepEqual([most, done, running('l29 story en')], [8, 30, undefined]);
  const line = Array.from({ length: 208 }, (_, i) => start(`m${i} story en`, work));
  assert.throws(() => start('m999 story en', work), /Very many people/);
  await Promise.all(line);
  await start('m999 story en', work);
});
test('numbers are counted in one step, and the statistics know what was saved', async () => {
  const s = await open(join(folder, 'counts.db'));
  try {
    assert.deepEqual(await Promise.all([s.count('docs opened'), s.count('docs opened'), s.count('docs opened', 3)]), [1, 2, 5]);
    await s.count('voice credits', 350.4);
    await s.count('voice credits', -50);
    assert.equal(await s.counted('voice credits'), 300);
    await s.count('lesson opened', 9, 'l1 story en');
    await s.count('lesson opened', 1, 'l2 story en');
    await s.count('lesson written', 2);
    await s.count('lesson tokens', 2000);
    const text = await stats(s);
    assert.match(text, /opened 10 times, written 2 times\. 80% were there already/);
    assert.match(text, /2,000 used, about 8,000 saved/);
  } finally {
    s.close();
  }
});
