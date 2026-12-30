// The board finds its own places. Whatever a writer draws, nothing may lie on something else.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compose } from '../engine/layout';
import { symbols } from '../engine/symbols';
import { draft } from '../engine/timing';
import { align } from '../engine/voice';
import type { Op } from '../engine/talk';

let seed = 11;
const rnd = (): number => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const pick = <T>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)]!;
const NAMES = ['App', 'Browser', 'Express app', 'PostgreSQL', 'Your PDF', 'Vector DB', 'LLM', 'user', 'Router', 'Middleware one', 'Access token', 'Job queue', 'Worker', 'Load balancer', 'Cache', 'Heap memory'];
const LABELS = ['request', 'reads', 'JSON answer', 'next()', '3 best chunks', 'token', undefined, undefined];
const NOTES = ['only one owner', '3,000 pages', 'slow, every time', 'runs before every request', 'just numbers'];
const CODE = { rows: ["const express = require('express')", 'const app = express()', '', "app.get('/', (req, res) => {", "  res.send('Hello World!')", '})'], first: 1, lang: 'js' };

function board(kind: 'chain' | 'loop' | 'pair' | 'fan' | 'tree' | 'none', n: number): Op[] {
  const ids = Array.from({ length: n }, (_, i) => `n${i}`);
  const names = [...NAMES].sort(() => rnd() - 0.5);
  const draw: Op[] = ids.map((id, i) => ({ do: 'box', id, text: names[i]!, ...(rnd() < 0.4 ? { icon: pick(['user', 'db', 'server', 'doc']) } : {}) }));
  const arrow = (a: number, b: number): void => {
    const text = pick(LABELS);
    if (a !== b) draw.push({ do: 'arrow', from: ids[a]!, to: ids[b]!, ...(text ? { text } : {}) });
  };
  for (let i = 1; i < n; i++) if (kind === 'chain' || kind === 'loop' || kind === 'pair') arrow(i - 1, i); else if (kind === 'fan') arrow(0, i); else if (kind === 'tree') arrow(Math.floor((i - 1) / 2), i);
  if (kind === 'loop') arrow(n - 1, 0);
  if (kind === 'pair') arrow(1, 0);
  for (const id of ids) if (rnd() < 0.35) draw.push({ do: 'note', to: id, text: pick(NOTES) });
  if (rnd() < 0.25) draw.push({ do: 'code', id: 'c', block: 'b1' });
  if (rnd() < 0.2) for (const text of ['one owner', 'only one at a time', 'gone at the end']) draw.push({ do: 'item', to: 'rules', text });
  return draw;
}
test('360 boards of every usual form: nothing touches anything', () => {
  const { of, lang } = symbols({ page: 'https://expressjs.com/', docs: 'Express.js', text: '' });
  let logos = 0;
  for (let i = 0; i < 360; i++) {
    const draw = board((['chain', 'loop', 'pair', 'fan', 'tree', 'none'] as const)[i % 6]!, 2 + Math.floor(rnd() * 5));
    const { lesson, troubles } = compose({ title: 'Ownership', steps: [{ name: 'x', say: 'one two three', fresh: false, draw }] }, i % 2 ? 'story' : 'problem', { code: () => CODE, pic: of, lang });
    assert.deepEqual(troubles, [], JSON.stringify(draw));
    assert.ok(lesson.steps[0]!.draw.length >= draw.length);
    logos += JSON.stringify(lesson).split('"logo"').length - 1;
  }
  assert.ok(logos > 200, `${logos} logos`);
});
test('a silent lesson has a time for every word, in order', () => {
  const say = "So the browser asks for the root. What does the app do? It sends Hello World back, and that's it.";
  const { lesson } = compose({ title: 'Hello', steps: [{ name: 'a', say, fresh: false, draw: [{ do: 'box', id: 'b', text: 'browser', at: 2 }] }, { name: 'b', say, fresh: true, draw: [] }] }, 'story', { code: () => undefined });
  for (const lang of ['en', 'hi'] as const) {
    const time = draft(lang === 'en' ? lesson : { ...lesson, steps: lesson.steps.map((s) => ({ ...s, say: { ...s.say, hi: [s.say.en, s.say.en] as [string, string] } })) }, lang);
    const all = time.flatMap((t) => t.words);
    assert.equal(all.length, say.split(' ').length * 2);
    assert.deepEqual(all, [...all].sort((a, b) => a - b));
    // About as fast as a teacher: between two and four words in a second.
    const pace = all.length / time.at(-1)!.end;
    assert.ok(pace > 2 && pace < 4, `${pace}`);
  }
});
test('Hindi words get their own letters, word for word', () => {
  const to = (a: string, b: string): string => align(a.split(' '), b.split(' ')).join(' ');
  assert.equal(to('Accha ek exam ka example lete hain.', 'अच्छा एक exam का example लेते हैं।'), 'अच्छा एक exam का example लेते हैं।');
  // One word was joined: that part stays as it was, the rest is right.
  assert.equal(to('Ab isse apni company ki policy poocho, theek hai?', 'अबइससे अपनी company की policy पूछो, ठीक है?'), 'Ab isse apni company की policy पूछो, ठीक है?');
  // Something was added at the end, or nothing came back at all.
  assert.equal(to('Ye server hai', 'ये server है धन्यवाद'), 'ये server hai');
  assert.equal(to('Ye server hai', ''), 'Ye server hai');
});
