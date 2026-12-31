// Our own voice: it costs nothing, nobody has to agree to a number, and it is only there while it runs. A small pretended lab speaks here.
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import type { Ai } from '../engine/ai';
import type { LessonRow } from '../engine/store';
import type { Written } from '../engine/write';
import { open } from './open';

/** One second of a low tone for every word, as a small wav. */
const tone = (seconds: number): string => {
  const n = 24000 * seconds;
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(24000, 24); b.writeUInt32LE(48000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(9000 * Math.sin(i / 20)), 44 + i * 2);
  return b.toString('base64');
};
const asked: { voice: string; steps: string[][] }[] = [];
let breaks = false;
const lab: Server = createServer((req, res) => {
  const parts: Buffer[] = [];
  req.on('data', (d: Buffer) => parts.push(d)).on('end', () => {
    if (req.url === '/alive') return res.end('{}');
    const body = JSON.parse(Buffer.concat(parts).toString()) as { voice: string; steps: string[][] };
    asked.push(body);
    res.write('{"done": 1, "of": 2}\n{"alive": true}\n');
    return res.end(`${JSON.stringify(breaks ? { wrong: 'out of memory' } : { steps: body.steps.map((s) => ({ audio: tone(s.length), starts: s.map((_, i) => i) })) })}\n`);
  });
});
await new Promise<void>((ok) => lab.listen(0, '127.0.0.1', ok));
const folder = mkdtempSync(join(tmpdir(), 'own-'));
Object.assign(process.env, { ENGINE_DATA: folder, ELEVENLABS_API_KEY: '', VOICE_URL: `http://127.0.0.1:${(lab.address() as AddressInfo).port}` });
const kept = join(process.cwd(), 'art/raw/voice');
const files = (): string[] => { try { return readdirSync(kept); } catch { return []; } };
const before = new Set(files());
const { hash } = await import('../engine/store');
const { docsVoice, scriptOf, speak, voiceOf, voiceSoon } = await import('../engine/voice');
const store = await open(join(folder, 'docs.db'));
after(() => {
  store.close();
  lab.close();
  rmSync(folder, { recursive: true, force: true });
  for (const f of files()) if (!before.has(f)) rmSync(join(kept, f));
});
const lesson: LessonRow = { id: 'l0', doc: 'k', chapter: 1, nr: 0, title: 'Water', page: 'https://example.com/docs', kind: 'idea', words: 60, hash: 'h', refs: [], part: 1, parts: 1 };
await store.saveDoc({ id: 'k', url: 'https://example.com/docs', title: 'Kettle', from: 'menu', state: 'ready', total: 1, done: 1, checked: Date.now() });
await store.saveMap('k', [{ nr: 1, title: 'Guide' }], [lesson]);
const script = async (style: 'story' | 'problem' | 'soft', ...say: string[]) => {
  await store.saveTalk({ lesson: 'l0', lang: 'en', style, hash: 'h', state: 'ready', model: 'test', made: 1, talk: { talk: { title: 'Water', steps: say.map((s) => ({ say: s })), skipped: [] }, left: [] } as unknown as Written });
  return scriptOf(store, (await store.talk('l0', 'en', style))!);
};
const ai = {} as Ai;

test('our own voice costs nothing, and every word has its time', async () => {
  const s = await script('story', `So this is C, ${hash(String(Math.random()))}.`, 'Now it boils.');
  assert.deepEqual(await docsVoice(store, 'k', 'story', 'en'), { state: 'free' });
  assert.deepEqual(await voiceSoon(store, lesson, 'story', 'en'), { state: 'none', may: false, cost: 0 });
  assert.deepEqual(await voiceOf(store, s), { state: 'none', may: false, cost: 0 });
  await speak(store, s, () => ai, true);
  const now = await voiceOf(store, s);
  assert.ok(now.state === 'ready', JSON.stringify(now));
  assert.deepEqual([asked[0]!.voice, asked[0]!.steps[1]], ['hitesh-en', ['Now', 'it', 'boils.']]);
  // Five words of a second each, a short silence, then the second step.
  assert.deepEqual(now.time[0]!.words, [0, 1, 2, 3, 4]);
  assert.deepEqual(now.time[1]!.words.map((t) => +(t - 5.6).toFixed(1)), [0, 1, 2]);
  assert.deepEqual(await store.counted('voice credits'), 0);
});
test('who has no voice of ours stays silent, and a mistake is said', async () => {
  assert.deepEqual(await docsVoice(store, 'k', 'soft', 'en'), { state: 'off' });
  const s = await script('problem', `Then it breaks, ${hash(String(Math.random()))}.`);
  const log = console.error;
  console.error = () => undefined;
  breaks = true;
  await speak(store, s, () => ai, true).finally(() => (console.error = log));
  assert.deepEqual(await voiceOf(store, s), { state: 'none', may: false, cost: 0, note: 'The recording did not work.' });
});
