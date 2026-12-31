// The voice of whole docs: one question with one total, and never a credit more than that. Nothing here asks the real voice service.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import type { Ai } from '../engine/ai';
import type { LessonRow, TalkRow } from '../engine/store';
import type { Written } from '../engine/write';
import { open } from './open';

const folder = mkdtempSync(join(tmpdir(), 'voice-'));
Object.assign(process.env, { ENGINE_DATA: folder, ELEVENLABS_API_KEY: 'test-key', VOICE_STORY: 'testvoice0001', VOICE_STORY_EN: 'testvoice0002', VOICE_PROBLEM: 'testvoice0003', VOICE_PER_DAY: '100000', VOICE_URL: '' });
const asked: string[] = [];
globalThis.fetch = (url) => {
  asked.push(String(url).replace(/^.*\/v1\//, '').split('?')[0]!);
  return Promise.resolve(Response.json({ detail: { status: 'quota_exceeded', message: 'This request exceeds your quota.' } }, { status: 401 }));
};
const { hash, Store } = await import('../engine/store');
const { agree, docsVoice, follow, scriptOf, speak, voiceOf, voiceSoon } = await import('../engine/voice');

const store = await open(join(folder, 'docs.db'));
after(() => {
  store.close();
  rmSync(folder, { recursive: true, force: true });
});
const lessons: LessonRow[] = [60, 300, 1000].map((words, i) => ({ id: `l${i}`, doc: 'k', chapter: 1, nr: i, title: `Lesson ${i}`, page: 'https://example.com/docs', kind: 'idea', words, hash: hash(`${i}`), refs: [], part: 1, parts: 1 }));
await store.saveDoc({ id: 'k', url: 'https://example.com/docs', title: 'Kettle', from: 'menu', state: 'ready', total: 1, done: 1, checked: Date.now() });
await store.saveMap('k', [{ nr: 1, title: 'Guide' }], lessons);
const talk = async (i: number): Promise<TalkRow> => {
  const steps = [{ say: 'So water gets warm, and then? Then it boils.' }, { say: `And this is lesson ${i}, that is it.` }];
  await store.saveTalk({ lesson: `l${i}`, lang: 'en', style: 'story', hash: hash(`${i}`), state: 'ready', model: 'test', made: 1, talk: { talk: { title: 'Water', steps, skipped: [] }, left: [] } as unknown as Written });
  return (await store.talk(`l${i}`, 'en', 'story'))!;
};
const ai = {} as Ai;

test('one total for all lessons, and what is recorded costs nothing more', async () => {
  const first = await docsVoice(store, 'k', 'story', 'en');
  // 110, 150 and 230 spoken words, 2.7 credits for each, and a tenth more.
  assert.deepEqual(first, { state: 'ask', lessons: 3, most: 1500, agreed: 0, used: 0 });
  // A long lesson turned out short: now it is counted exactly.
  const script = await scriptOf(store, await talk(2));
  assert.equal(script.doc, 'k');
  const second = await docsVoice(store, 'k', 'story', 'en');
  assert.ok(second.state === 'ask' && second.most < 1100 && second.most >= 800, JSON.stringify(second));
  mkdirSync(join(folder, 'voice'));
  writeFileSync(join(folder, 'voice', `${script.name}.json`), JSON.stringify({ time: [] }));
  const third = await docsVoice(store, 'k', 'story', 'en');
  assert.ok(third.state === 'ask' && third.most <= second.most, JSON.stringify(third));
  assert.equal((await voiceOf(store, script)).state, 'ready');
});

test('nothing is recorded without a yes, or over the total', async () => {
  const script = await scriptOf(store, await talk(0));
  const { cost } = await voiceOf(store, script) as { cost: number };
  assert.ok(cost > 20 && cost < 100, `${cost}`);
  assert.deepEqual(await voiceOf(store, script), { state: 'none', may: false, cost });
  asked.length = 0;
  await speak(store, script, () => ai);
  await follow(store, (await store.talk('l0', 'en', 'story'))!, ai);
  assert.deepEqual(asked, []);
  // Two credits are a yes, but not enough for this lesson.
  const little = await agree(store, 'k', 'story', 'en', 2);
  assert.ok(little.state === 'on' && little.agreed === 2);
  assert.deepEqual(await voiceOf(store, script), { state: 'none', may: false, cost });
  await speak(store, script, () => ai);
  assert.deepEqual(asked, []);
  // Nobody can agree to more than all lessons can take.
  const much = await agree(store, 'k', 'story', 'en', 1e8);
  assert.ok(much.state === 'on' && much.agreed === much.most);
  assert.deepEqual(await voiceOf(store, script), { state: 'none', may: true, cost });
});

test('a recording that fails gives its credits back and says why, and is not tried again by itself', async () => {
  const row = (await store.talk('l0', 'en', 'story'))!;
  const script = await scriptOf(store, row);
  const log = console.error;
  console.error = () => undefined;
  try {
    await Promise.all([follow(store, row, ai), speak(store, script, () => ai)]);
  } finally {
    console.error = log;
  }
  assert.deepEqual(asked, ['text-to-speech/testvoice0002/with-timestamps']);
  assert.equal((await store.voice('k'))!.used, 0);
  const now = await voiceOf(store, script);
  assert.ok(now.state === 'none' && now.may && now.note === 'The voice account has no credits left.');
  await follow(store, row, ai);
  assert.equal(asked.length, 1);
});

test('one lesson alone is recorded without a yes for the docs, and they do not pay for it', async () => {
  await store.agreeVoice('k', 0);
  const script = await scriptOf(store, await talk(1));
  const now = await voiceOf(store, script);
  assert.ok(now.state === 'none' && !now.may);
  asked.length = 0;
  await speak(store, script, () => ai);
  assert.equal(asked.length, 0);
  const log = console.error;
  console.error = () => undefined;
  try {
    await speak(store, script, () => ai, true);
  } finally {
    console.error = log;
  }
  assert.equal(asked.length, 1);
  assert.deepEqual({ ...(await store.voice('k')) }, { most: 0, used: 0 });
  assert.equal(await store.counted('voice credits'), 0, 'it failed, so the day has its credits back');
  // Not written yet: more than such lessons really take, and far less than all of them.
  const soon = await voiceSoon(store, lessons[1]!, 'story', 'en');
  assert.deepEqual(soon, { state: 'none', may: false, cost: 700, guess: true });
  assert.deepEqual(await voiceSoon(store, lessons[1]!, 'soft', 'en'), { state: 'off' });
});
test('credits are taken only as long as there are some, and a stop stops', async () => {
  await store.agreeVoice('k', 100);
  assert.equal(await store.takeVoice('k', 70), true);
  assert.equal(await store.takeVoice('k', 31), false);
  assert.equal(await store.takeVoice('k', 30), true);
  assert.equal(await store.takeVoice('k', -20), true);
  assert.deepEqual({ ...(await store.voice('k')) }, { most: 100, used: 80 });
  assert.equal(await store.takeVoice('nothing', 1), false);
  const stopped = await agree(store, 'k', 'story', 'en', 0);
  assert.ok(stopped.state === 'on' && stopped.agreed === 80 && stopped.used === 80);
  assert.equal(await store.takeVoice('k', 1), false);
});
