// The site stands on a server without a graphics card, and the voices stand at home. Here both work together, with the real program from home and a small pretended lab.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { spawn, type ChildProcess } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import type { Written } from '../engine/write';
import { open } from './open';
import { lab as pretended } from './lab';

const KEY = 'a made-up word that is long enough for this test';
const folder = mkdtempSync(join(tmpdir(), 'studio-'));
Object.assign(process.env, { ENGINE_DATA: folder, VOICE_KEPT: join(folder, 'kept'), ELEVENLABS_API_KEY: '', VOICE_URL: '', VOICE_KEY: KEY });
const { brought, gaveUp, isStudio, nextOrder, opened, speakThere, stillAt } = await import('../engine/studio');
const { docsVoice, scriptOf, speak, voiceOf } = await import('../engine/voice');
const store = await open(join(folder, 'docs.db'));
const lab = await pretended();

/** The two addresses of the site, without the site around them. */
const site: Server = createServer((req, res) => void (async () => {
  const parts: Buffer[] = [];
  for await (const p of req) parts.push(p as Buffer);
  if (!isStudio(req.headers.authorization ?? null)) return res.writeHead(401).end();
  const name = req.url!.split('/')[3];
  if (!name) {
    const order = await nextOrder(undefined, 300);
    return order ? res.end(JSON.stringify(order)) : res.writeHead(204).end();
  }
  const type = req.headers['content-type'] ?? '';
  if (type.startsWith('multipart/')) {
    // The door of the site only takes what says how big it is.
    assert.ok(Number(req.headers['content-length']) > 0);
    const form = await new Response(Buffer.concat(parts), { headers: { 'content-type': type } }).formData();
    return res.end(JSON.stringify({ wanted: brought(name, new Uint8Array(await (form.get('sound') as File).arrayBuffer()), JSON.parse(form.get('time') as string)) }));
  }
  const { wrong } = JSON.parse(Buffer.concat(parts).toString()) as { wrong?: string };
  if (wrong) gaveUp(name, wrong);
  return res.end(JSON.stringify({ wanted: !wrong && stillAt(name) }));
})().catch((e: unknown) => res.writeHead(422).end(String(e))));
await new Promise<void>((ok) => site.listen(0, '127.0.0.1', ok));
let home: ChildProcess | undefined;
after(async () => {
  home?.kill();
  site.close();
  lab.close();
  await store.close();
  rmSync(folder, { recursive: true, force: true });
});
await store.saveDoc({ id: 'k', url: 'https://example.com/docs', title: 'Kettle', from: 'menu', state: 'ready', total: 1, done: 1, checked: Date.now() });
await store.saveMap('k', [{ nr: 1, title: 'Guide' }], [{ id: 'l0', doc: 'k', chapter: 1, nr: 0, title: 'Water', page: 'https://example.com/docs', kind: 'idea', words: 60, hash: 'h', refs: [], part: 1, parts: 1 }]);
const script = async (...say: string[]) => {
  await store.saveTalk({ lesson: 'l0', lang: 'en', style: 'story', hash: 'h', state: 'ready', model: 'test', made: 1, talk: { talk: { title: 'Water', steps: say.map((s) => ({ say: s })), skipped: [] }, left: [] } as unknown as Written });
  return scriptOf(store, (await store.talk('l0', 'en', 'story'))!);
};
const quiet = async (work: () => Promise<unknown>): Promise<void> => {
  const log = console.error;
  console.error = () => undefined;
  await work().finally(() => (console.error = log));
};
const until = async (what: () => boolean): Promise<void> => {
  for (const end = Date.now() + 15_000; !what();) {
    assert.ok(Date.now() < end, 'this takes too long');
    await new Promise((ok) => setTimeout(ok, 20));
  }
};
const order = (name: string) => ({ name, style: 'story' as const, lang: 'en' as const, steps: [{ shown: 'One.', read: 'One.' }] });
const mp3 = new Uint8Array(2000).fill(0x55).map((b, i) => [0x49, 0x44, 0x33][i] ?? b);

test('only our studio gets in, and without it the site has no voice', async () => {
  for (const wrong of [null, '', 'Bearer ', 'Bearer other', KEY, `bearer ${KEY}`]) assert.equal(isStudio(wrong), false, String(wrong));
  assert.equal(isStudio(`Bearer ${KEY}`), true);
  process.env.VOICE_KEY = 'short';
  assert.equal(isStudio('Bearer short'), false, 'a word that can be guessed opens nothing');
  process.env.VOICE_KEY = KEY;
  assert.equal(opened(), false);
  assert.deepEqual(await docsVoice(store, 'k', 'story', 'en'), { state: 'off' });
});
test('a lesson goes to one studio only, and comes back whole or not at all', async () => {
  const [a, b] = [speakThere(order('a')), speakThere(order('b'))];
  assert.deepEqual([(await nextOrder(undefined, 0))?.name, (await nextOrder(undefined, 0))?.name, await nextOrder(undefined, 0)], ['a', 'b', undefined]);
  assert.equal(stillAt('a'), true);
  const time = [{ start: 0, end: 1, words: [0] }];
  assert.throws(() => brought('a', new Uint8Array(2000), time), /not the recording/, 'no sound');
  assert.throws(() => brought('a', mp3, [...time, ...time]), /not the recording/, 'one step too many');
  assert.throws(() => brought('a', mp3, [{ start: 'x' }]));
  assert.equal(brought('a', mp3, time), true);
  assert.deepEqual((await a).time, time);
  gaveUp('b', 'out of memory');
  await assert.rejects(b, /out of memory/);
  assert.equal(brought('b', mp3, time), false, 'nobody waits for it any more');
  assert.equal(stillAt('a'), false);
});
test('if a studio goes away, another one gets its lesson, and nobody waits for ever', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: Date.now() });
  const work = speakThere(order('c'));
  const gone = assert.rejects(work, /studio is closed/);
  assert.equal((await nextOrder(undefined, 0))!.name, 'c');
  t.mock.timers.tick(50_000);
  assert.equal(await nextOrder(undefined, 0), undefined, 'somebody is still at it');
  t.mock.timers.tick(15_000);
  assert.equal((await nextOrder(undefined, 0))!.name, 'c');
  t.mock.timers.tick(200_000);
  await gone;
  assert.equal(opened(), false);
});
test('on a rented computer the program ends by itself when nobody needs it', async () => {
  const { studio } = await import('../pipeline/studio.mjs');
  const began = Date.now();
  await studio({ site: `http://127.0.0.1:${(site.address() as AddressInfo).port}`, key: KEY, say: () => undefined, idle: 400 });
  assert.ok(Date.now() - began >= 400 && Date.now() - began < 9000);
});
test('the program from home speaks a lesson of the site', async () => {
  const said: string[] = [];
  const env: NodeJS.ProcessEnv = { ...process.env, VOICE_URL: lab.url, VOICE_KEY: KEY };
  home = spawn(process.execPath, ['pipeline/studio.mjs', `http://127.0.0.1:${(site.address() as AddressInfo).port}`], { env });
  home.stdout!.on('data', (d) => said.push(String(d)));
  home.stderr!.on('data', (d) => said.push(String(d)));
  // The test before this one has turned the clock.
  (globalThis as unknown as { docsStudio: { seen: number } }).docsStudio.seen = 0;
  await until(() => opened());
  assert.deepEqual(await docsVoice(store, 'k', 'story', 'en'), { state: 'free' });
  const s = await script(`So this is C, ${Math.random()}.`, 'Now it boils.');
  assert.deepEqual(await voiceOf(store, s), { state: 'none', may: false, cost: 0 });
  const work = speak(store, s, true);
  assert.deepEqual(await voiceOf(store, s), { state: 'recording' });
  await work;
  const now = await voiceOf(store, s);
  assert.ok(now.state === 'ready', JSON.stringify([now, said]));
  assert.deepEqual([now.time.length, now.time[1]!.words.length], [2, 3]);
  // The same program goes on after a mistake, and the page hears of it.
  lab.breaks = true;
  const bad = await script(`Then it breaks, ${Math.random()}.`);
  await quiet(() => speak(store, bad, true));
  assert.deepEqual(await voiceOf(store, bad), { state: 'none', may: false, cost: 0, note: 'The recording did not work.' });
  assert.ok(opened() && home.exitCode === null, said.join(''));
});
