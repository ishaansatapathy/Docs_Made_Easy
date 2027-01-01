// Our own voice: it costs nothing, nobody has to agree to a number, and it is only there while it runs. A small pretended lab speaks here.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import type { LessonRow } from '../engine/store';
import type { Written } from '../engine/write';
import { SPEAKERS, speakerOf } from '../lib/speakers';
import { lab as pretended } from './lab';
import { open } from './open';

const lab = await pretended();
const folder = mkdtempSync(join(tmpdir(), 'own-'));
Object.assign(process.env, { ENGINE_DATA: folder, VOICE_KEPT: join(folder, 'kept'), ELEVENLABS_API_KEY: '', VOICE_URL: lab.url });
const { rested } = await import('../pipeline/record.mjs');
const { hash } = await import('../engine/store');
const { docsVoice, scriptOf, speak, voiceOf, voiceSoon } = await import('../engine/voice');
const store = await open(join(folder, 'docs.db'));
after(() => {
  store.close();
  lab.close();
  rmSync(folder, { recursive: true, force: true });
});
const lesson: LessonRow = { id: 'l0', doc: 'k', chapter: 1, nr: 0, title: 'Water', page: 'https://example.com/docs', kind: 'idea', words: 60, hash: 'h', refs: [], part: 1, parts: 1 };
await store.saveDoc({ id: 'k', url: 'https://example.com/docs', title: 'Kettle', from: 'menu', state: 'ready', total: 1, done: 1, checked: Date.now() });
await store.saveMap('k', [{ nr: 1, title: 'Guide' }], [lesson]);
const script = async (style: 'story' | 'problem' | 'soft', ...say: string[]) => {
  await store.saveTalk({ lesson: 'l0', lang: 'en', style, hash: 'h', state: 'ready', model: 'test', made: 1, talk: { talk: { title: 'Water', steps: say.map((s) => ({ say: s })), skipped: [] }, left: [] } as unknown as Written });
  return scriptOf(store, (await store.talk('l0', 'en', style))!);
};

test('our own voice costs nothing, and every word has its time', async () => {
  const s = await script('story', `So this is C, ${hash(String(Math.random()))}.`, 'Now it boils. Then req.body is there.');
  assert.deepEqual(await docsVoice(store, 'k', 'story', 'en'), { state: 'free' });
  assert.deepEqual(await voiceSoon(store, lesson, 'story', 'en'), { state: 'none', may: false, cost: 0 });
  assert.deepEqual(await voiceOf(store, s), { state: 'none', may: false, cost: 0 });
  await speak(store, s, true);
  const now = await voiceOf(store, s);
  assert.ok(now.state === 'ready', JSON.stringify(now));
  assert.deepEqual([lab.asked[0]!.voice, lab.asked[0]!.steps[1]], ['hitesh-en', ['Now', 'it', 'boils.', 'Then', 'request.body', 'is', 'there.']]);
  // Every word was a second long, and stays so. Only after a sentence and a step comes a rest that the voice itself did not make.
  const [a, b] = now.time.map((s) => s.words) as [number[], number[]];
  const gaps = [...a, ...b].map((t, i, all) => +(all[i + 1]! - t).toFixed(1)).slice(0, -1);
  assert.deepEqual([...gaps.slice(0, 4), ...gaps.slice(5, 7), ...gaps.slice(8)], Array(9).fill(1));
  assert.ok(gaps[4]! > 1.9 && gaps[7]! > 1.4 && gaps[4]! > gaps[7]!, `${gaps}`);
  assert.equal(b.length, 7, 'one time for every word that is shown');
  assert.deepEqual(await store.counted('voice credits'), 0);
});
test('a rest comes in front of the breath, and the end of a word stays with its word', () => {
  // A word with a late "t", silence, a breath, silence, the next word. In steps of 10 ms: how many, and how loud.
  const heard = (parts: [number, number][]) => Int16Array.from(parts.flatMap(([n, loud]) => Array.from({ length: n * 441 }, (_, i) => Math.round(20_000 * loud * Math.sin(i / 8)))));
  const quiet = (pcm: Buffer) => {
    const all = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2);
    const low = Array.from({ length: Math.floor(all.length / 441) }, (_, i) => Math.max(...all.subarray(i * 441, (i + 1) * 441).map(Math.abs)) < 600);
    return low.reduce<number[]>((out, q, i) => (q ? [...(low[i - 1] ? out.slice(0, -1) : out), (low[i - 1] ? out.at(-1)! : 0) + 1] : out), []);
  };
  for (const [before, after] of [[50, 60], [20, 15], [140, 5]] as const) {
    const all = heard([[100, 1], [10, 0], [8, 0.4], [before, 0], [25, 0.2], [after, 0], [100, 1]]);
    const next = (143 + before + after) / 100;
    const { pcm, less } = rested(all, [{ last: 0, to: next, long: 1 }]);
    const [late, rest, short] = quiet(pcm) as [number, number, number];
    assert.ok(late <= 11 && Math.abs(rest + 25 + short - 100) <= 3 && short <= 9 && rest > 60, `${before} ${after}: ${quiet(pcm)}`);
    assert.ok(Math.abs(next - less(next) - 2.18) < 0.02, `the next word is ${next - less(next)}`);
  }
});
test('whoever wants it slow gets a recording of its own, in which the voice itself is slower', async () => {
  await script('story', `Water boils, ${hash(String(Math.random()))}. Then it steams.`, 'That is all.');
  const row = (await store.talk('l0', 'en', 'story'))!;
  const [usual, slow] = [await scriptOf(store, row), await scriptOf(store, row, { slow: true })];
  assert.ok(usual.name !== slow.name && slow.slow && !usual.slow);
  await Promise.all([speak(store, usual, true), speak(store, slow, true)]);
  const [a, b] = [await voiceOf(store, usual), await voiceOf(store, slow)];
  assert.ok(a.state === 'ready' && b.state === 'ready' && b.slow && !a.slow && a.audio !== b.audio);
  assert.deepEqual(lab.asked.slice(-2).map((x) => !!x.slow).sort(), [false, true]);
  assert.ok(b.time.at(-1)!.end > a.time.at(-1)!.end, 'its rests are longer too');
});
test('a calm lesson has a recording for every voice, the lessons of the teachers have one', async () => {
  for (const [style, many] of [['soft', 2], ['story', 1]] as const) {
    await script(style, 'Water is hot.');
    const row = (await store.talk('l0', 'en', style))!;
    const names = await Promise.all((['asha', 'rohan'] as const).map(async (who) => (await scriptOf(store, row, { who })).name));
    assert.equal(new Set(names).size, many, style);
  }
  assert.deepEqual([speakerOf('rohan'), speakerOf('nobody'), speakerOf(null)], ['rohan', 'asha', 'asha']);
  const frames = JSON.parse(readFileSync('lib/frames.json', 'utf8')) as object;
  for (const { sprite } of SPEAKERS) assert.ok(sprite in frames, sprite);
});
test('who has no voice of ours stays silent, and a mistake is said', async () => {
  assert.deepEqual(await docsVoice(store, 'k', 'soft', 'en'), { state: 'off' });
  const s = await script('problem', `Then it breaks, ${hash(String(Math.random()))}.`);
  const log = console.error;
  console.error = () => undefined;
  lab.breaks = true;
  await speak(store, s, true).finally(() => (console.error = log));
  assert.deepEqual(await voiceOf(store, s), { state: 'none', may: false, cost: 0, note: 'The recording did not work.' });
});
