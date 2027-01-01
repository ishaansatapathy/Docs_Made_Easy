// The way from the docs to a lesson, with a writer that gives answers we know: is every mistake found, and does a correction arrive?
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { Ai } from '../engine/ai';
import { badness, check, numbers } from '../engine/check';
import { answer, answerId, material, type Answered } from '../engine/doubt';
import { lexicon, rules, task, type Piece, type Place } from '../engine/prompt';
import { hash, Store } from '../engine/store';
import { mend, Talk, wordsOf } from '../engine/talk';
import { retold } from '../engine/retell';
import { retellLesson, teach, writeLesson, type Written } from '../engine/write';
import { draft } from '../engine/timing';
import { WAYS } from '../lib/ways';
import { read, STYLE_IDS, styleOf, type Lesson } from '../lib/class/types';
import { open } from './open';

const CODE = "const kettle = require('kettle');\nconst pot = kettle({ target: 96 });\npot.on('ready', () => {\n  pot.pour('cup');\n});";
const BLOCKS = [
  { kind: 'text' as const, text: 'Kettle heats water in a loop. A sensor reads the temperature, and the loop stops when the water reaches the target of 96 degrees. Without the sensor the water would boil until nothing is left.' },
  { kind: 'code' as const, text: CODE, lang: 'js' },
  { kind: 'text' as const, text: 'If the lid is open, `pot.heat()` throws a `LidError` and nothing is heated. Close the lid and call it again.' },
];
const pieces: Piece[] = BLOCKS.map((block, i) => ({ id: `b${i + 1}`, block, path: ['Kettle', 'Heating'], page: 'https://example.com/docs/heating' }));
const place: Place = { docs: 'Kettle', chapter: 'Guide', title: 'Heating', kind: 'idea', nr: 1, of: 2, before: ['Install Kettle'], next: 'Safety' };
const GOOD = {
  title: 'Heating',
  steps: [
    { name: 'No sensor', story: false, fresh: false, uses: ['b1'], say: "So let's say there is water on the fire, and nobody looks at it. What happens? It boils and boils, until nothing is left.", draw: ['box:w water @ water on', 'note:w nobody looks #pink @ nobody looks', 'bad:w @ nothing is'] },
    { name: 'The loop', story: false, fresh: true, uses: ['b1'], say: "So Kettle does it in a loop. It heats a little, a sensor reads the temperature, and it asks, are we there? At ninety six degrees it's done, and the loop stops.", draw: ['box:k Kettle #yellow @ Kettle does', 'box:s sensor @ sensor reads', 'arrow:k>s heats @ heats a', 'arrow:s>k temperature @ temperature', 'run:k>s>k @ are we', 'note:k 96 degrees #green @ ninety six'] },
    { name: 'The code', story: false, fresh: true, uses: ['b2'], say: "Now look at the code. We bring in kettle, and we give it a target. Then pot dot on says, when you're ready, pour me a cup.", draw: ['code:b2 1-5 @ the code', 'point:b2 1 @ bring in', 'point:b2 2 @ a target', 'point:b2 3-5 @ pot dot'] },
    { name: 'Open lid', story: false, fresh: true, uses: ['b3'], say: "And if the lid is open? Then heat throws a LidError, and nothing gets warm. You close it, you call it once more, and that's it.", draw: ['box:lid open lid @ lid is', 'box:e LidError #pink @ a LidError', 'arrow:lid>e throws @ throws', 'note:lid close it #green @ close it'] },
  ],
  skipped: [], question: { ask: 'Why does it need the sensor?', answer: 'Only the sensor knows when to stop.' },
};
type Raw = typeof GOOD;
const proof = async (change: (t: Raw) => void, lang: 'en' | 'hi' = 'en') => {
  const raw = structuredClone(GOOD);
  change(raw);
  return check(Talk.parse(raw), pieces, place, 'story', lang, await lexicon());
};
const said = (list: { what: string }[]): string => list.map((p) => p.what).join('\n');

test('a good lesson passes', async () => {
  const p = await proof(() => undefined);
  assert.equal(said(p.problems), '');
  assert.deepEqual(p.taught, { b1: [0, 1], b2: [2], b3: [3] });
});
test('every planted mistake is found', async () => {
  const cases: [name: string, change: (t: Raw) => void, found: RegExp][] = [
    ['a wrong number', (t) => { t.steps[1]!.say = t.steps[1]!.say.replace('ninety six', 'eighty five'); }, /do not have the number 85/],
    ['a wrong number on the board', (t) => { t.steps[1]!.draw[5] = 'note:k 212 degrees @ ninety six'; }, /number 212/],
    ['a product that the docs do not know', (t) => { t.steps[0]!.say = t.steps[0]!.say.replace('nobody', 'the Teamaker'); }, /do not mention Teamaker/],
    ['code that does not exist', (t) => { t.steps[3]!.draw[1] = 'box:e waterError() @ a LidError'; }, /"waterError\(\)"/],
    ['a piece that is left out', (t) => { t.steps.pop(); }, /b3 is missing/],
    ['a piece that is only named', (t) => { t.steps[3] = { ...t.steps[3]!, say: 'And that is really all there is to know here, so we go on with the next thing now, right?', draw: ['box:x next @ next thing'] }; }, /nothing from it is there/],
    ['code that is never shown', (t) => { t.steps[2]!.draw = ['box:c kettle @ kettle', 'note:c a target @ a target']; }, /code of b2 is never shown/],
    ['a sentence from the docs', (t) => { t.steps[1]!.say = 'A sensor reads the temperature, and the loop stops when the water reaches the target of ninety six degrees.'; }, /copied from the docs/],
    ['symbols that nobody can say', (t) => { t.steps[2]!.say = t.steps[2]!.say.replace('pot dot on', 'pot.on('); }, /cannot be spoken/],
    ['a short form that is said as it is', (t) => { t.steps[2]!.say = t.steps[2]!.say.replace('We bring in kettle', 'We bring in kettle and req'); }, /"request" and not "req"/],
    ['words of a machine', (t) => { t.steps[1]!.say = t.steps[1]!.say.replace('a sensor', 'a powerful sensor'); }, /sounds like a machine/],
    ['too much talk', (t) => { t.steps[0]!.say += ` ${'And it goes on and on, for hours. '.repeat(30)}`; }, /At most \d+: say the same shorter/],
    ['an empty board', (t) => { t.steps[0]!.draw = []; }, /Nothing appears/],
    ['a step that teaches nothing', (t) => { t.steps.push({ ...t.steps[0]!, name: 'The end', story: false, uses: [], fresh: true, say: "So that was it, and now you know how it works, right?", draw: ['box:x the end @ was it'] }); }, /teaches no piece of the docs/],
    ['a line that nobody understands', (t) => { t.steps[0]!.draw.push('a nice picture of tea'); }, /Nobody understands "a nice picture of tea"/],
  ];
  for (const [name, change, found] of cases) assert.match(said((await proof(change)).problems), found, name);
  assert.match(said((await proof(() => undefined, 'hi')).problems), /Write Hinglish/);
});
test('numbers are read as digits and as words', () => {
  assert.deepEqual(numbers('port 3000 and HTTP 404'), [3000, 404]);
  assert.deepEqual(numbers('one hundred twenty three, two lakh rows, teen hazaar'), [123, 200000, 3000]);
  assert.deepEqual(numbers('around ninety six degrees'), [96]);
});

const draw = (say: string, list: string[]) => Talk.parse({ title: 'x', steps: [{ name: 'x', say, uses: [], draw: list }] }).steps;
test('things appear on their word, and never before they exist', () => {
  const [s] = draw('So the browser asks for the root, and the app sends Hello back.', ['run:b>a @ asks for', 'arrow:b>a / @ root', 'box:b browser @ browser', 'box:a App #yellow @ the app']);
  assert.deepEqual(s!.draw.map((d) => [d.do, d.at]), [['box', 2], ['box', 8], ['arrow', 8], ['run', 8]]);
});
test('what is used but was never drawn is added', () => {
  const steps = mend(draw('It goes to the browser, and line two says why.', ['arrow:server>browser html @ the browser', 'point:b2 2 @ line two', 'good:server @ why', 'good:server @ why', 'bad:n1 @ why']), (id) => id === 'b2');
  assert.deepEqual(steps[0]!.draw.map((d) => `${d.do} ${d.id ?? d.to ?? ''} ${d.text ?? ''}`.trim()), ['box server server', 'box browser browser', 'arrow browser html', 'code b2', 'point b2', 'good server', 'bad n1']);
});
test('two things with one id stay two things', () => {
  const [one, two] = [draw('First you run the setup, and it makes a folder.', ['box:cmd npm init @ the setup', 'arrow:cmd>folder @ makes', 'box:folder my app @ folder']), draw('Then you start it, and it reads the folder.', ['box:cmd npm start @ start', 'arrow:cmd>folder reads @ reads', 'good:cmd @ folder'])];
  const code = (): boolean => false;
  const steps = mend([...one, ...two], code);
  assert.deepEqual(steps.map((s) => s.draw.map((d) => `${d.do} ${d.id ?? d.to ?? ''} ${d.from ?? ''} ${d.text ?? ''}`.replace(/ +/g, ' ').trim())), [['box cmd npm init', 'box folder my app', 'arrow folder cmd'], ['box cmd-2 npm start', 'arrow folder cmd-2 reads', 'good cmd-2']]);
  // Every round of corrections goes over it again.
  assert.deepEqual(mend(steps, code), steps);
  assert.deepEqual(mend([steps[0]!, ...two], code).map((s) => s.draw), steps.map((s) => s.draw));
});

/** A writer that gives these answers, one after the other. */
const writer = (...answers: unknown[]): Ai & { asked: string[] } => {
  const asked: string[] = [];
  return { asked, company: 'ollama', model: 'test', ask: async (q) => {
    asked.push(q.turns.at(-1)!.text);
    const text = typeof answers[0] === 'string' ? (answers.shift() as string) : JSON.stringify(answers.shift());
    q.onText?.(text);
    return { text, model: 'test', read: 10, wrote: 5 };
  } };
};
const wrong = structuredClone(GOOD);
wrong.steps[1]!.say = wrong.steps[1]!.say.replace('ninety six', 'eighty five');

test('a mistake goes back to the writer, and only that step is changed', async () => {
  const ai = writer(wrong, { steps: [{ nr: 2, ...GOOD.steps[1] }], skipped: [] });
  const got = await writeLesson({ ai, pieces, place, style: 'story', lang: 'en' });
  assert.equal(got.tries, 2);
  assert.match(ai.asked[1]!, /Step 2: The docs do not have the number 85/);
  assert.deepEqual(got.talk.steps.map((s) => s.name), GOOD.steps.map((s) => s.name));
  assert.deepEqual(got.left, []);
  assert.deepEqual(got.pieces.map((p) => p.steps), [[0, 1], [2], [3]]);
  // The player needs a time for every word, and every word on which something appears.
  got.lesson.steps.forEach((s, i) => {
    const { words, marks } = read(s.say.en);
    assert.equal(got.time[i]!.words.length, words.length);
    for (const d of s.draw) assert.ok(!d.on || marks[d.on] !== undefined, `${s.name}: ${d.on}`);
  });
  // The code on the board is the code of the docs, letter by letter.
  const shown = JSON.stringify(got.lesson.steps[2]!.draw);
  for (const row of CODE.split('\n')) assert.ok(shown.includes(JSON.stringify(row).slice(1, -1)), row);
});
test('code that a weak writer forgets is shown all the same, and its question is no step', async () => {
  const weak = structuredClone(GOOD);
  weak.steps[2]!.draw = ['box:c kettle @ kettle'];
  weak.steps.push({ name: 'Question', story: false, fresh: false, uses: [], say: GOOD.question.ask, draw: ['box:q why? @ sensor'] });
  // It cannot find an end, and rings the same thing again and again.
  for (const name of ['Summary', 'Goodbye']) weak.steps.push({ name, story: false, fresh: false, uses: [], say: 'So that was heating, and now you know all of it, from the first drop to the last. '.repeat(3), draw: ['good:c @ heating'] });
  const got = await writeLesson({ ai: writer(weak, '', ''), pieces, place, style: 'story', lang: 'en' });
  assert.equal(got.talk.steps.length, 4);
  assert.deepEqual(got.talk.steps[2]!.draw.map((d) => d.do), ['code', 'box']);
  assert.ok(got.left.some((p) => /never shown/.test(p.what)), 'it is still noted');
});
test('things from the example do not get into a lesson about something else', async () => {
  const weak = structuredClone(GOOD);
  weak.steps[0]!.draw.push('box:db Vector DB @ boils', 'arrow:w>db @ boils', 'note:w tokens cost money @ boils', 'note:w nothing left @ left');
  const got = await writeLesson({ ai: writer(weak, '', ''), pieces, place, style: 'problem', lang: 'en' });
  const texts = got.talk.steps[0]!.draw.map((d) => `${d.do} ${d.text ?? ''}`.trim());
  assert.ok(texts.includes('note nothing left'));
  for (const no of ['box Vector DB', 'box db', 'arrow', 'note tokens cost money']) assert.ok(!texts.includes(no), `${no} in ${texts.join(', ')}`);
});
test('a step that begins with the step before says it only once', async () => {
  const weak = structuredClone(GOOD);
  weak.steps[1]!.say = `${GOOD.steps[0]!.say} ${GOOD.steps[1]!.say}`;
  const got = await writeLesson({ ai: writer(weak, '', ''), pieces, place, style: 'story', lang: 'en' });
  const good = await writeLesson({ ai: writer(GOOD), pieces, place, style: 'story', lang: 'en' });
  assert.deepEqual(got.talk.steps.map((s) => s.say), good.talk.steps.map((s) => s.say));
  assert.deepEqual(got.lesson, good.lesson);
});
test('an answer that is no lesson is asked for again, and in the end it is an error', async () => {
  const got = await writeLesson({ ai: writer('Sure! Here is your lesson.', `Here:\n\`\`\`json\n${JSON.stringify(GOOD)}\n\`\`\``), pieces, place, style: 'story', lang: 'en' });
  assert.equal(got.talk.steps.length, 4);
  await assert.rejects(writeLesson({ ai: writer('no', 'no', 'no'), pieces, place, style: 'story', lang: 'en' }), /did not give back a lesson/);
});
test('every way of teaching has its own rules and its own pace', async () => {
  const all = await Promise.all(STYLE_IDS.map((s) => rules(s, 'hi')));
  assert.equal(new Set(all).size, 3);
  const long = await Promise.all((['story', 'soft'] as const).map(async (style) => (await writeLesson({ ai: writer(GOOD), pieces, place, style, lang: 'en' })).time.at(-1)!.end));
  assert.ok(long[1]! > long[0]! * 1.08, 'the soft voice takes its time');
  assert.deepEqual([styleOf('soft'), styleOf('problem'), styleOf('nonsense'), styleOf(null)], ['soft', 'problem', 'story', 'story']);
});
/** The same lesson in Hinglish, with the marks of its board. */
const HINGLISH = {
  steps: [
    { nr: 1, say: "Accha, let's say aag par {1}water rakha hai, aur {2}koi dekh hi nahi raha. Kya hoga? Wo boil hota rahega, hota rahega, jab tak {3}kuch bhi na bache." },
    { nr: 2, say: 'Toh {1}Kettle ye kaam ek loop mein karta hai. Thoda heat karta hai, phir ek {2}sensor {3}temperature padhta hai, aur poochta hai, {4}ho gaya kya? {5}Ninety six degrees par kaam khatam, aur loop ruk jaata hai.' },
    { nr: 3, say: 'Ab {1}code dekho. Pehle kettle ko {2}bring in kiya, phir usko {3}ek target diya. Aur {4}pot dot on bolta hai, jab ready ho jao, toh ek cup daal do.' },
    { nr: 4, say: 'Aur agar {1}lid khula hai? Toh heat {2}ek LidError throw karta hai, aur kuch garam nahi hota. Aap usko {3}band karo, ek baar aur call karo, bas.' },
  ],
  question: { ask: 'Isko sensor kyun chahiye?', answer: 'Sirf sensor ko pata hai ki kab rukna hai.' },
};
/** What is drawn and where, without the words that start it. */
const board = (w: Written) => w.lesson.steps.map((s) => ({ view: s.view, draw: s.draw.map(({ on: _, ...d }) => d) }));
test('in the other language a lesson keeps its board, and only the words are written', async () => {
  const twin = await writeLesson({ ai: writer(GOOD), pieces, place, style: 'story', lang: 'en' });
  const ai = { ...writer(HINGLISH), company: 'google' as const };
  const got = await retellLesson({ ai, twin, pieces, place, style: 'story', lang: 'hi' });
  assert.deepEqual([got.tries, said(got.left)], [1, '']);
  assert.deepEqual(board(got), board(twin), 'every thing stands where it stood');
  assert.match(ai.asked[0]!, /Step 2, 3 sentences [^\n]*:\nSo \{1\}Kettle does it/);
  assert.ok(!got.talk.steps.some((s) => /[{}]/.test(s.say)));
  assert.equal(got.talk.question!.ask, HINGLISH.question.ask);
  // Everything appears on the word that names it now, also where the words have another order.
  const on = (i: number, what: string): string => wordsOf(got.talk.steps[i]!.say)[got.talk.steps[i]!.draw.find((d) => d.text === what)!.at!]!;
  assert.deepEqual([on(0, 'water'), on(0, 'nobody looks'), on(1, 'Kettle'), on(3, 'LidError')], ['water', 'koi', 'Kettle', 'ek']);
  got.lesson.steps.forEach((s, i) => {
    const { words, marks } = read(s.say.hi[0]);
    assert.equal(got.time[i]!.words.length, words.length);
    for (const d of s.draw) assert.ok(!d.on || marks[d.on] !== undefined, `${s.name}: ${d.on}`);
  });
});
test('a writer that forgets marks or steps hears of it, and no thing comes before what it needs', async () => {
  const twin = await writeLesson({ ai: writer(GOOD), pieces, place, style: 'story', lang: 'en' });
  const o = { twin, pieces, place, style: 'story' as const, lang: 'hi' as const };
  const weak = structuredClone(HINGLISH);
  for (const i of [1, 3]) weak.steps[i]!.say = weak.steps[i]!.say.replace(/\{\d\}/g, '');
  const big = (...answers: unknown[]) => ({ ...writer(...answers), company: 'google' as const });
  // It never finds its marks. Technical words are found without one, all others come about as late as before.
  const got = await retellLesson({ ...o, ai: big(weak, weak, weak) });
  assert.deepEqual(board(got), board(twin));
  const { say, draw: ops } = got.talk.steps[1]!;
  assert.deepEqual([wordsOf(say)[ops[0]!.at!], wordsOf(say)[ops[1]!.at!]], ['Kettle', 'sensor']);
  for (const s of got.talk.steps) for (const d of s.draw) if (d.do === 'arrow') for (const id of [d.from, d.to]) assert.ok(d.at! >= (s.draw.find((x) => x.id === id)?.at ?? 0));
  const told = big(weak, HINGLISH);
  const good = await retellLesson({ ...o, ai: told });
  assert.match(told.asked[1]!, /Step 2: \{4\} is missing[^]*Step 4: \{2\}, \{3\} are missing/);
  assert.deepEqual([good.tries, said(good.left)], [2, '']);
  // Whoever leaves out half of what was said hears of it too.
  assert.match(said(retold(twin.talk, { steps: HINGLISH.steps.map((s, i) => (i ? s : { nr: 1, say: 'Aag par {1}water hai, {2}koi {3}nahi.' })) })!.lost), /Only 6 words, before there were 24/);
  // A step is missing, so it gets one after the other. The one with a mistake comes once more.
  const one = big({ steps: HINGLISH.steps.slice(1) }, ...weak.steps, HINGLISH.question, HINGLISH.steps[1], HINGLISH.steps[3]);
  const slow = await retellLesson({ ...o, ai: one });
  assert.deepEqual([one.asked.length, slow.tries, said(slow.left)], [8, 3, '']);
  assert.match(one.asked[6]!, /Now only step 2[^]*Your last try: [^]*\{4\} is missing/);
  assert.deepEqual([board(slow), slow.talk.question], [board(twin), HINGLISH.question]);
  assert.equal(retold(twin.talk, { steps: ['one'] }), undefined);
  await assert.rejects(retellLesson({ ...o, ai: big(...Array.from({ length: 20 }, () => 'no')) }), /could not say this lesson/);
});
test('without a recording a lesson also takes its time', () => {
  for (const style of STYLE_IDS) for (const lang of ['en', 'hi'] as const) {
    const lesson = { style, steps: GOOD.steps.map(({ say }) => ({ say: { en: say, hi: [say] } })) } as unknown as Lesson;
    const words = GOOD.steps.reduce((n, s) => n + read(s.say).words.length, 0);
    const pace = (words * 60) / draft(lesson, lang).at(-1)!.end;
    assert.ok(pace > 115 && pace < 165, `${style} ${lang}: ${pace.toFixed(0)} words a minute`);
  }
});
test('a lesson is written once and kept, a question is answered from the docs', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'lesson-'));
  const store = await open(join(folder, 'docs.db'));
  try {
    await store.saveDoc({ id: 'k', url: 'https://example.com/docs', title: 'Kettle', from: 'menu', state: 'ready', total: 1, done: 1, checked: Date.now() });
    await store.savePages('k', [{ url: pieces[0]!.page, nr: 0, depth: 0, title: 'Heating', state: 'ready', words: 60, gaps: [] }]);
    await store.saveSections('k', pieces[0]!.page, [{ path: ['Kettle', 'Heating'], blocks: BLOCKS }]);
    await store.index('k');
    const [section] = await store.sections('k');
    await store.saveMap('k', [{ nr: 1, title: 'Guide' }], [{ id: 'l1', doc: 'k', chapter: 1, nr: 1, title: 'Heating', page: pieces[0]!.page, kind: 'idea', words: 60, hash: hash('1'), refs: [{ section: section!.id, from: 0, to: 3 }], part: 1, parts: 1 }]);
    const ai = writer(GOOD);
    const first = await teach(store, 'l1', 'story', 'en', ai);
    assert.equal(first!.state, 'ready');
    const again = await teach(store, 'l1', 'story', 'en', ai);
    assert.equal(again!.made, first!.made);
    assert.equal(ai.asked.length, 1);
    // Whoever changes the language gets the same board. In another style the lesson is another one.
    const hi = await teach(store, 'l1', 'story', 'hi', writer(...HINGLISH.steps, HINGLISH.question));
    assert.deepEqual(board(hi!.talk as Written), board(first!.talk as Written));
    const other = writer(GOOD);
    await teach(store, 'l1', 'problem', 'en', other);
    assert.match(other.asked[0]!, /The source:/);

    const lesson = (await store.lesson('l1'))!;
    const reply = { title: 'Open lid', steps: [{ ...GOOD.steps[3], fresh: false }], skipped: [], question: GOOD.question };
    const done = await answer(store, { id: 'q1', question: 'What if the lid is open?', lesson, style: 'story', lang: 'en' }, writer(reply, { steps: [], skipped: [] }, { steps: [], skipped: [] }));
    assert.equal(done.state, 'ready');
    const talk = done.talk as Written & { sources: { url: string }[] };
    assert.deepEqual(talk.sources.map((s) => s.url), [pieces[0]!.page]);
    assert.ok(badness({ problems: talk.left, taught: {}, skipped: [] }) < 10, said(talk.left));
    assert.equal((done.talk as unknown as Answered).beyond, undefined);

    // The writer knows what was said until the lesson was stopped. The same words at another place are another question.
    const why = { question: 'Why this and not the other way?', lesson, style: 'story' as const, lang: 'en' as const };
    assert.deepEqual((await material(store, { ...why, at: 1 })).place.heard!.map((s) => s.name), GOOD.steps.slice(0, 2).map((s) => s.name));
    assert.notEqual(await answerId(store, { ...why, at: 1 }), await answerId(store, { ...why, at: 2 }));
    // The four buttons under a lesson: the writer is told how to explain it, and only gets the lesson itself.
    for (const way of WAYS) {
      const { place, pieces: given } = await material(store, { ...why, question: way.ask, at: 1 });
      const told = task(place, given);
      assert.ok(told.includes(way.how) && !told.includes('Clear up this one doubt'), way.name);
      assert.equal(given.length, 3);
    }
    // The docs do not always say why. Then the writer may, and it is said that it did.
    const own = { ...GOOD.steps[0]!, name: 'Shorter to write', story: true, uses: [], fresh: true, say: "So why like this? Because you make it once, you keep it under a short name, and then everybody in the kitchen uses the same one." , draw: ['box:o one kettle @ make it', 'note:o same for all #green @ the same'] };
    const free = await answer(store, { id: 'q2', ...why, at: 1 }, writer({ ...reply, title: 'One for all', steps: [own] }, { steps: [], skipped: [] }, { steps: [], skipped: [] }));
    assert.equal(free.state, 'ready', free.note);
    assert.equal((free.talk as unknown as Answered).beyond, true);
  } finally {
    store.close();
    rmSync(folder, { recursive: true, force: true });
  }
});
