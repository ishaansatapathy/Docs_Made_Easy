// An app like Claude gets a pass and makes a lesson, over the same door and in the same language as the real one.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import type { DocRow, Store } from '../engine/store';
import type { Written } from '../engine/write';
import { lab as pretended } from './lab';
import { open } from './open';

const lab = await pretended();
const folder = mkdtempSync(join(tmpdir(), 'connect-'));
Object.assign(process.env, { ENGINE_DATA: folder, VOICE_KEPT: join(folder, 'kept'), NODE_ENV: 'development', ENGINE_LISTEN: '1500', ENGINE_ALIVE: '200', ELEVENLABS_API_KEY: '', VOICE_URL: lab.url });
const store = await open(join(folder, 'docs.db'));
(globalThis as { docsStore?: Store }).docsStore = store;
const { appOf, Ask, callsItself, clientId } = await import('../engine/passes');
const { connector } = await import('../engine/tools');
const { hash, ownName } = await import('../engine/store');
const { Ear, tell } = await import('../engine/news');
const { live } = await import('../engine/http');
const { scriptOf, speak } = await import('../engine/voice');
const { linesOpen } = await import('../engine/limits');
const { NextRequest } = await import('next/server.js');
after(async () => {
  await store.close();
  lab.close();
  rmSync(folder, { recursive: true, force: true });
});
const { people } = store;
const { passes } = people;
const DAY = 24 * 3600_000;
const HOME = 'http://localhost:3118/callback';
const person = (sub: string) => people.enter({ company: 'google', sub, name: sub, email: `${sub}@gmail.com`, proven: true });
const yes = async (who: string, now = Date.now()) => {
  const word = randomBytes(32).toString('base64url');
  const o = { client: 'app-1', home: HOME, word };
  return { o, code: await passes.allow({ who, app: 'Claude', client: o.client, home: HOME, proof: createHash('sha256').update(word).digest('base64url') }, now) };
};

test('only Claude, ChatGPT and programs on the own computer get an answer', () => {
  for (const home of ['https://chatgpt.com/connector_platform_oauth_redirect', 'https://chatgpt.com/connector/oauth/Ab_c-12']) assert.equal(appOf(home)!.host, 'chatgpt.com', home);
  for (const home of ['https://chatgpt.com/connector/oauth/', 'https://chatgpt.com/connector/oauth/a/../../evil', 'https://chatgpt.com/connector/oauth/a?next=evil', 'https://chatgpt.com.evil.example/connector_platform_oauth_redirect', 'http://chatgpt.com/connector_platform_oauth_redirect', 'https://chatgpt.com/share/x']) assert.equal(appOf(home), undefined, home);
  assert.equal(appOf('https://claude.ai/api/mcp/auth_callback')!.host, 'claude.ai');
  for (const home of [HOME, 'http://127.0.0.1:51000/callback', 'http://[::1]:9/cb']) assert.equal(appOf(home)!.local, true, home);
  for (const home of ['https://evil.example/api/mcp/auth_callback', 'https://claude.ai.evil.example/api/mcp/auth_callback', 'https://claude.ai/api/mcp/auth_callback?next=evil', 'http://localhost.evil.example/cb', 'http://localhost@evil.example/cb', 'https://localhost/cb', 'javascript:alert(1)', 'nothing']) assert.equal(appOf(home), undefined, home);
  const ask = { response_type: 'code', client_id: 'a', redirect_uri: HOME, code_challenge: 'x'.repeat(43), code_challenge_method: 'S256' };
  assert.ok(Ask.safeParse(ask).success);
  assert.ok(!Ask.safeParse({ ...ask, code_challenge: undefined }).success && !Ask.safeParse({ ...ask, code_challenge_method: 'plain' }).success);
});
test('a code works once, for the app that asked for it', async () => {
  const { id } = await person('anna');
  const { code, o } = await yes(id);
  const pass = (await passes.trade(code, o))!;
  assert.equal((await passes.holder(pass.work))!.who, id);
  for (const wrong of [pass.renew, code, 'made up']) assert.equal(await passes.holder(wrong), undefined, 'only the pass itself opens the door');
  assert.equal((await passes.list(id)).length, 1);
  // Somebody has seen the code and tries it too. Then nobody may go on with it.
  assert.equal(await passes.trade(code, o), undefined);
  assert.equal(await passes.holder(pass.work), undefined);
  assert.equal((await passes.list(id)).length, 0);
  for (const other of [{ word: 'other' }, { client: 'app-2' }, { home: 'http://localhost:4000/callback' }]) {
    const one = await yes(id);
    assert.equal(await passes.trade(one.code, { ...one.o, ...other }), undefined, JSON.stringify(other));
  }
  const late = await yes(id, Date.now() - 6 * 60_000);
  assert.equal(await passes.trade(late.code, late.o), undefined, 'after five minutes');
});
test('a pass is renewed, and a stolen one ends the connection', async () => {
  const { id } = await person('bert');
  const now = Date.now();
  const { code, o } = await yes(id, now);
  const one = (await passes.trade(code, o, now))!;
  assert.equal(await passes.holder(one.work, now + 61 * 60_000), undefined, 'it works for an hour');
  const two = (await passes.renew(one.renew, o.client, now + 1000))!;
  assert.equal((await passes.holder(two.work, now + 2000))!.who, id);
  assert.ok(await passes.renew(one.renew, o.client, now + 30_000), 'the answer was lost, so it asks again');
  assert.equal(await passes.renew(two.renew, 'app-2', now + 3000), undefined, 'another app');
  assert.equal(await passes.renew(one.renew, o.client, now + 5 * 60_000), undefined, 'much later it is somebody else');
  assert.equal(await passes.holder(two.work, now + 5 * 60_000), undefined);
  assert.deepEqual(await passes.list(id), []);
});
test('somebody can disconnect an app, but not the one of another person', async () => {
  const [a, b] = [await person('cora'), await person('dora')];
  const { code, o } = await yes(a.id);
  const pass = (await passes.trade(code, o))!;
  const [linked] = await passes.list(a.id);
  await passes.cut(b.id, linked!.line);
  assert.ok(await passes.holder(pass.work));
  await passes.cut(a.id, linked!.line);
  assert.equal(await passes.holder(pass.work), undefined);
  assert.equal(await passes.renew(pass.renew, o.client), undefined);
  const again = await yes(a.id);
  const last = (await passes.trade(again.code, again.o))!;
  await people.remove(a.id);
  assert.equal(await passes.holder(last.work), undefined, 'a deleted account has no passes');
});
test('the database holds no secret', async () => {
  const { id } = await person('emil');
  const { code, o } = await yes(id);
  const pass = (await passes.trade(code, o))!;
  const rows = JSON.stringify(await (store as unknown as { all: (sql: string) => Promise<unknown[]> }).all('select * from passes'));
  for (const s of [code, pass.work, pass.renew, o.word]) assert.ok(!rows.includes(s));
});

// The docs of a kettle: one lesson that has something to teach, and one more.
const CODE = "const kettle = require('kettle');\nconst pot = kettle({ target: 96 });\npot.on('ready', () => {\n  pot.pour('cup');\n});";
const BLOCKS = [
  { kind: 'text' as const, text: 'Kettle heats water in a loop. A sensor reads the temperature, and the loop stops when the water reaches the target of 96 degrees. Without the sensor the water would boil until nothing is left.' },
  { kind: 'code' as const, text: CODE, lang: 'js' },
  { kind: 'text' as const, text: 'If the lid is open, `pot.heat()` throws a `LidError` and nothing is heated. Close the lid and call it again.' },
];
const STEPS = [
  { name: 'No sensor', uses: ['b1'], say: "So let's say there is water on the fire, and nobody looks at it. What happens? It boils and boils, until nothing is left.", draw: ['box:w water @ water on', 'note:w nobody looks #pink @ nobody looks', 'bad:w @ nothing is'] },
  { name: 'The loop', fresh: true, uses: ['b1'], say: "So Kettle does it in a loop. It heats a little, a sensor reads the temperature, and it asks, are we there? At ninety six degrees it's done, and the loop stops.", draw: ['box:k Kettle #yellow @ Kettle does', 'box:s sensor @ sensor reads', 'arrow:k>s heats @ heats a', 'arrow:s>k temperature @ temperature', 'run:k>s>k @ are we', 'note:k 96 degrees #green @ ninety six'] },
  { name: 'The code', fresh: true, uses: ['b2'], say: "Now look at the code. We bring in kettle, and we give it a target. Then pot dot on says, when you're ready, pour me a cup.", draw: ['code:b2 1-5 @ the code', 'point:b2 1 @ bring in', 'point:b2 2 @ a target', 'point:b2 3-5 @ pot dot'] },
  { name: 'Open lid', fresh: true, uses: ['b3'], say: "And if the lid is open? Then heat throws a LidError, and nothing gets warm. You close it, you call it once more, and that's it.", draw: ['box:lid open lid @ lid is', 'box:e LidError #pink @ a LidError', 'arrow:lid>e throws @ throws', 'note:lid close it #green @ close it'] },
];
async function docs(id: string, url: string): Promise<[string, string]> {
  const page = `${url}/heating`;
  await store.saveDoc({ id, url, title: 'Kettle', from: 'menu', state: 'ready', total: 1, done: 1, checked: Date.now() } as DocRow);
  await store.savePages(id, [{ url: page, nr: 0, depth: 0, title: 'Heating', md: '', state: 'ready', words: 90, gaps: [] }]);
  await store.saveSections(id, page, [{ path: ['Kettle', 'Heating'], blocks: BLOCKS }]);
  const [s] = await store.sections(id);
  const base = { doc: id, chapter: 1, page, kind: 'idea' as const, words: 90, refs: [{ section: s!.id, from: 0, to: 3 }], part: 1, parts: 1 };
  const [one, two] = [hash(`${id} 1`), hash(`${id} 2`)];
  await store.saveMap(id, [{ nr: 1, title: 'Guide' }], [{ ...base, id: one, nr: 1, title: 'Heating', hash: 'h1' }, { ...base, id: two, nr: 2, title: 'Safety', hash: 'h2' }]);
  return [one, two];
}

const SITE = 'http://localhost:5180';
const door = connector((work) => void work);
let nr = 0;
/** One message of an app, as Claude sends it. */
async function send(who: string, method: string, params: object = {}): Promise<Record<string, unknown>> {
  const res = await door.fetch(new Request(`${SITE}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-11-25' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++nr, method, params }) }), { authInfo: { token: 't', clientId: 'c', scopes: [], extra: { who, site: SITE } } });
  const text = await res.text();
  assert.equal(res.status, 200, text);
  const got = JSON.parse(/^data: (.*)$/m.exec(text)?.[1] ?? text) as { result?: Record<string, unknown>; error?: unknown };
  assert.ok(got.result, JSON.stringify(got.error));
  return got.result;
}
const use = async (who: string, name: string, args: object): Promise<{ text: string; wrong: boolean }> => {
  const r = await send(who, 'tools/call', { name, arguments: args }) as { content: { text: string }[]; isError?: boolean };
  return { text: r.content[0]!.text, wrong: !!r.isError };
};

test('an app writes a lesson, corrects it, and only its person gets it', async () => {
  const [me, other] = [(await person('finn')).id, (await person('gina')).id];
  const doc = 'aaaa00000000000a';
  const [one, two] = await docs(doc, 'https://kettle.example/docs');
  const hello = await send(me, 'initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  assert.match(String(hello.instructions), /You write the lessons/);
  const { tools } = await send(me, 'tools/list') as { tools: { name: string; title: string; annotations: object }[] };
  assert.deepEqual(tools.map((t) => t.name), ['open_docs', 'writing_rules', 'get_lesson', 'wait_for_lesson', 'save_lesson', 'correct_lesson', 'save_words']);
  assert.ok(tools.every((t) => t.title && t.annotations));

  const list = await use(me, 'open_docs', { link: 'https://kettle.example/docs/heating' });
  assert.match(list.text, /2 lessons in 1 chapters[^]*Chapter 1: Guide \(2 lessons\)\n- \w+ Heating\n/);
  assert.equal((await people.history(me))[0]!.doc, doc, 'it stands in their history');
  assert.match((await use(me, 'writing_rules', {})).text, /save_lesson/);
  const task = await use(me, 'get_lesson', { docs: doc });
  assert.ok(task.text.startsWith(`lesson: ${one}, style: story, lang: en`) && task.text.includes('reaches the target of 96 degrees'));

  // The number is wrong, and one piece is missing.
  const steps = structuredClone(STEPS);
  steps[1]!.say = steps[1]!.say.replace('ninety six', 'eighty five');
  const first = await use(me, 'save_lesson', { lesson: one, title: 'Heating', steps: steps.slice(0, 3), question: { ask: 'Why does it need the sensor?', answer: 'Only the sensor knows when to stop.' } });
  assert.match(first.text, /not good yet[^]*1 No sensor, 2 The loop, 3 The code[^]*number 85/);
  assert.match(first.text, /b3 is missing/);
  const second = await use(me, 'correct_lesson', { lesson: one, steps: [{ nr: 2, ...STEPS[1] }, { nr: 4, ...STEPS[3] }] });
  assert.ok(second.text.startsWith(`"Heating" is ready. The person can watch it here: ${SITE}/learn/${doc}?lesson=${one}&style=story&lang=en`), second.text);
  assert.match(second.text, new RegExp(`not written yet: ${two} Safety`));

  const row = (await store.talk(ownName(one, me), 'en', 'story'))!;
  const talk = row.talk as Written;
  assert.deepEqual([row.model, talk.tries, talk.left, talk.lesson.steps.length, talk.talk.steps.map((s) => s.name)], ['connector', 2, [], 4, STEPS.map((s) => s.name)]);
  assert.equal(await store.talk(one, 'en', 'story'), undefined, 'not for everybody');
  assert.deepEqual([(await store.written(doc, me)).length, (await store.written(doc, other)).length], [1, 0]);
  // A correction that makes it worse does not count.
  await use(me, 'correct_lesson', { lesson: one, steps: [{ nr: 1, ...STEPS[0], say: 'It needs 777 bottles, and then 888 more of them.' }] });
  assert.equal(((await store.talk(ownName(one, me), 'en', 'story'))!.talk as Written).talk.steps[0]!.say, talk.talk.steps[0]!.say);
});
test('what somebody opens on the website is written by their app', async () => {
  const [me, other] = [(await person('lena')).id, (await person('milo')).id];
  const doc = 'aaaa00000000000f';
  const [one, two] = await docs(doc, 'https://jug.example/docs');
  const { wishes } = people;
  const how = { style: 'story' as const, lang: 'en' as const };
  assert.equal(await wishes.listens(me), false);
  assert.match((await use(me, 'wait_for_lesson', {})).text, /Nothing new yet. Call wait_for_lesson again/);
  assert.equal(await wishes.listens(me), true, 'the app is there now');

  // What the person waits for comes before what is only written ahead.
  await wishes.ask(me, { id: two, ...how, lesson: two, doc }, 1);
  await wishes.ask(me, { id: one, ...how, lesson: one, doc });
  assert.match((await use(other, 'wait_for_lesson', {})).text, /Nothing new yet/, 'nobody gets the wish of somebody else');
  const task = await use(me, 'wait_for_lesson', {});
  assert.ok(task.text.startsWith(`lesson: ${one}, style: story, lang: en`) && task.text.includes('96 degrees'), task.text);
  assert.equal((await wishes.get(me, { id: one, ...how }))!.state, 'taken');

  // It is saved, but the page still waits for what is corrected.
  const first = await use(me, 'save_lesson', { lesson: one, title: 'Heating', steps: STEPS.slice(0, 3) });
  assert.match(first.text, /not good yet/);
  assert.equal((await wishes.get(me, { id: one, ...how }))!.state, 'fixing');
  const second = await use(me, 'correct_lesson', { lesson: one, steps: [{ nr: 4, ...STEPS[3] }] });
  assert.match(second.text, /"Heating" is ready[^]*wait_for_lesson again/);
  assert.equal(await wishes.get(me, { id: one, ...how }), undefined);

  // A question is answered in the same way, and only its person gets the answer.
  const id = 'doubt-0000-1111';
  await wishes.ask(me, { id, ...how, lesson: one, doc, question: 'What happens if the lid is open?' });
  const asked = await use(me, 'wait_for_lesson', {});
  assert.ok(asked.text.startsWith('The person has a question.') && asked.text.includes(`lesson: ${id}`) && asked.text.includes('asks: "What happens if the lid is open?"'), asked.text);
  assert.match((await use(other, 'save_lesson', { lesson: id, title: 'Lid', steps: [STEPS[3]] })).text, /not open any more/);
  const answer = { lesson: id, title: 'Open lid', steps: [{ ...STEPS[3], uses: [/\[(b\d+)\] [^\n]*LidError/.exec(asked.text)![1]] }] };
  const saved = await use(me, 'save_lesson', answer);
  assert.ok(!saved.wrong, saved.text);
  const talk = (await store.talk(id, 'en', 'story'))!.talk as Written & { question: string; sources: { url: string }[] };
  assert.deepEqual([talk.question, talk.sources[0]!.url], ['What happens if the lid is open?', 'https://jug.example/docs/heating']);
  await wishes.done(me, { id, ...how });

  // Last comes what was written ahead. If somebody else has written it in the meantime, there is nothing to do.
  await store.saveTalk({ ...(await store.talk(ownName(one, me), 'en', 'story'))!, lesson: two, hash: 'h2' });
  assert.match((await use(me, 'wait_for_lesson', {})).text, /Nothing new yet/);
  assert.equal(await wishes.get(me, { id: two, ...how }), undefined);
});
test('whoever goes through all docs has the next lessons written in their order', async () => {
  const me = (await person('nils')).id;
  const doc = 'aaaa0000000000e1';
  const { wishes } = people;
  const wish = (id: string) => ({ id, style: 'story' as const, lang: 'en' as const, lesson: id, doc });
  const T = Date.now();
  await wishes.ask(me, wish('third'), 2, T + 1);
  await wishes.ask(me, wish('second'), 1, T);
  assert.equal((await wishes.next(me, T + 2))!.id, 'second');
  // Now it is the next one, and somebody opens another lesson.
  await wishes.ask(me, wish('fourth'), 2, T + 3);
  await wishes.ask(me, wish('third'), 1, T + 3);
  await wishes.ask(me, wish('other'), 0, T + 3);
  assert.deepEqual([(await wishes.next(me, T + 4))!.id, (await wishes.next(me, T + 4))!.id, (await wishes.next(me, T + 4))!.id], ['other', 'third', 'fourth']);
});
test('in the other language the board stays, and the app only finds the words', async () => {
  const me = (await person('rosa')).id;
  const doc = 'aaaa00000000000d0';
  const [one] = await docs(doc, 'https://teapot.example/docs');
  const { wishes } = people;
  const en = { style: 'story' as const, lang: 'en' as const };
  const hi = { ...en, lang: 'hi' as const };
  assert.ok(!(await use(me, 'save_lesson', { lesson: one, title: 'Heating', steps: STEPS })).wrong);
  const talk = async (lang: 'en' | 'hi') => (await store.talk(ownName(one, me), lang, 'story'))!.talk as Written;
  const board = (w: Written) => w.lesson.steps.map((x) => [x.name, x.view, x.draw.map(({ on: _, ...d }) => d)]);

  await wishes.ask(me, { id: one, ...hi, lesson: one, doc });
  const task = await use(me, 'wait_for_lesson', {});
  assert.ok(task.text.includes('save_words') && task.text.includes('{1}'), task.text);
  assert.ok(task.text.length < 9000, `${task.text.length} letters to read`);
  const steps = [
    "Accha, let's say aag par {1}water rakha hai, aur {2}koi dekh hi nahi raha. Kya hoga? Wo boil hota rahega, hota rahega, jab tak {3}kuch bhi na bache.",
    'Toh {1}Kettle ye kaam ek loop mein karta hai. Thoda {2}heat karta hai, phir ek {3}sensor {4}temperature padhta hai, aur poochta hai, {5}ho gaya kya? {6}Ninety six degrees par kaam khatam, aur loop ruk jaata hai.',
    'Ab {1}code dekho. Pehle kettle ko {2}bring in kiya, phir usko {3}ek target diya. Aur {4}pot dot on bolta hai, jab ready ho jao, toh ek cup daal do.',
    'Aur agar {1}lid khula hai? Toh heat {2}throw karta hai {3}ek LidError, aur kuch garam nahi hota. Aap usko {4}band karo, ek baar aur call karo, bas.',
  ];
  const saved = await use(me, 'save_words', { lesson: one, ...hi, steps });
  assert.ok(!saved.wrong, saved.text);
  assert.deepEqual(board(await talk('hi')), board(await talk('en')), 'the same picture');
  await wishes.done(me, { id: one, ...hi });

  // The voice reads Hindi only in its own letters. We spell it ourselves, so neither the app nor a key is needed.
  await speak(store, await scriptOf(store, (await store.talk(ownName(one, me), 'hi', 'story'))!), true);
  assert.deepEqual([lab.asked[0]!.voice, lab.asked[0]!.steps[3]!.slice(0, 5)], ['hitesh-hi', ['और', 'अगर', 'lid', 'खुला', 'है?']]);
  assert.match((await talk('hi')).talk.steps[3]!.say, /^Aur agar lid khula hai/, 'the page still shows Latin letters');
});
test('a wish is not lost, not given twice, and not kept for ever', async () => {
  const me = (await person('nora')).id;
  const { wishes } = people;
  const wish = (id: string, style: 'story' | 'problem' = 'story') => ({ id, style, lang: 'en' as const, lesson: id, doc: 'd' });
  const T = Date.now();
  const M = 60_000;
  await wishes.ask(me, wish('a'), 0, T);
  await wishes.ask(me, wish('a', 'problem'), 0, T + 1);
  await wishes.ask(me, wish('b'), 0, T + 2);
  const both = await Promise.all([wishes.next(me, T + 3), wishes.next(me, T + 3), wishes.next(me, T + 3)]);
  assert.deepEqual(both.map((w) => w && `${w.id} ${w.style}`).sort(), ['a problem', 'b story', undefined], 'another style takes the place of the one before');
  assert.equal(await wishes.next(me, T + 5 * M), undefined);
  assert.ok(await wishes.next(me, T + 9 * M), 'the app was closed in the middle, so it is free again');
  await wishes.ask(me, wish('c'), 0, T);
  assert.equal(await wishes.next(me, T + 25 * 60 * M), undefined, 'a day later nobody waits');
  for (let i = 0; i < 40; i++) await wishes.ask(me, wish(`many ${i}`), 0, T + 1000 + i);
  let n = 0;
  while (await wishes.next(me, T + 2000)) n++;
  assert.ok(n <= 31 && n >= 28, String(n));
  // It stops after ten minutes without work, and a new start begins from zero.
  assert.equal(await wishes.heard(me, false, T), 0);
  assert.equal(await wishes.heard(me, false, T + 2 * M), 2 * M);
  assert.equal(await wishes.heard(me, true, T + 3 * M), 0);
  assert.equal(await wishes.heard(me, false, T + 9 * M), 0);
  await people.remove(me);
  assert.equal(await wishes.listens(me, T + 9 * M), false);
});
test('Claude Code holds one line, and the wish comes over it at once', async () => {
  const { id: me } = await person('hanna');
  const doc = 'aaaa0000000000aa';
  const [one] = await docs(doc, 'https://pan.example/docs');
  const { wishes } = people;
  const how = { style: 'soft' as const, lang: 'en' as const };
  const hold = async (signal: AbortSignal) => {
    const res = await door.fetch(new Request(`${SITE}/mcp`, { method: 'POST', signal, headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-11-25' }, body: JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'wait_for_lesson', arguments: {}, _meta: { progressToken: 'p1' } } }) }), { authInfo: { token: 't', clientId: 'c', scopes: [], extra: { who: me, app: 'Claude Code', site: SITE } } });
    return res.body!.pipeThrough(new TextDecoderStream()).getReader();
  };
  const line = await hold(new AbortController().signal);
  let got = '';
  // Longer than any other app would wait. In between there are only signs of life.
  const from = Date.now();
  while (Date.now() - from < 2000) got += (await line.read()).value ?? '';
  assert.ok(got.split('notifications/progress').length > 4 && !got.includes('"result"'), got);
  assert.equal((await wishes.doing(me)).state, 'there');
  const at = Date.now();
  await wishes.ask(me, { id: one, ...how, lesson: one, doc });
  while (!got.includes('"result"')) got += (await line.read()).value ?? '';
  assert.ok(got.includes(`lesson: ${one}, style: soft`), got.slice(-300));
  assert.ok(Date.now() - at < 400, `${Date.now() - at} ms`);
  assert.deepEqual(await wishes.doing(me), { state: 'writing', lesson: one, open: 0 });
  await wishes.done(me, { id: one, ...how });

  // Its window is closed. The page hears it at once and does not wait for nothing.
  const closed = new AbortController();
  const next = await hold(closed.signal);
  await next.read();
  assert.equal((await wishes.doing(me)).state, 'there');
  const ear = new Ear([`who ${me}`]);
  closed.abort();
  await ear.next(3000);
  ear.close();
  await new Promise((ok) => setTimeout(ok, 300));
  assert.equal((await wishes.doing(me)).state, 'away');
});
test('an open app hears that the tools have changed', async () => {
  const me = (await person('nora')).id;
  const gone = new AbortController();
  const res = await door.fetch(new Request(`${SITE}/mcp`, {
    method: 'POST',
    signal: gone.signal,
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2026-07-28', 'mcp-method': 'subscriptions/listen' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 'l1', method: 'subscriptions/listen', params: { notifications: { toolsListChanged: true }, _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientInfo': { name: 'claude-code', version: '1' }, 'io.modelcontextprotocol/clientCapabilities': {} } } }),
  }), { authInfo: { token: 't', clientId: 'c', scopes: [], extra: { who: me, app: 'Claude Code', site: SITE } } });
  assert.equal(res.status, 200);
  const from = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  assert.match((await from.read()).value!, /acknowledged/);
  connector((work) => void work); // The dev server loads the file again.
  assert.match((await from.read()).value!, /tools\/list_changed/);
  gone.abort();
});
test('a page hears every change at once, until it is finished', async () => {
  let now = { state: 'writing', steps: 0 };
  let looked = 0;
  const ask = (accept: string, signal?: AbortSignal) => live(new NextRequest('http://localhost:5180/api/x', { headers: { accept, 'x-forwarded-for': '9.9.9.9' }, ...(signal ? { signal } : {}) }), ['test thing'], async () => (looked++, { ...now }), (n) => n.state === 'writing');
  assert.deepEqual(await (await ask('application/json')).json(), now, 'who does not listen gets one answer');
  const res = await ask('application/x-ndjson');
  assert.equal(res.headers.get('content-type'), 'application/x-ndjson');
  assert.equal(linesOpen(), 1);
  const from = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  const hear = async () => JSON.parse((await from.read()).value!) as typeof now;
  assert.deepEqual(await hear(), now);
  for (const next of [{ state: 'writing', steps: 1 }, { state: 'writing', steps: 2 }, { state: 'ready', steps: 3 }]) {
    now = next;
    const at = Date.now();
    tell('test thing');
    assert.deepEqual(await hear(), next);
    assert.ok(Date.now() - at < 600, `${Date.now() - at} ms`);
  }
  assert.equal((await from.read()).done, true);
  assert.equal(linesOpen(), 0);
  assert.equal(looked, 5, 'nobody looks without a reason');
  // Somebody closes the page in the middle.
  now = { state: 'writing', steps: 0 };
  const gone = new AbortController();
  await ask('application/x-ndjson', gone.signal);
  assert.equal(linesOpen(), 1);
  gone.abort();
  await new Promise((ok) => setTimeout(ok, 400));
  assert.equal(linesOpen(), 0);
  // What is finished needs no line.
  now = { state: 'ready', steps: 3 };
  assert.match((await ask('application/x-ndjson')).headers.get('content-type')!, /^application\/json/);
});
test('a program on the own computer says its name', async () => {
  assert.deepEqual(['Claude Code (docs-made-easy)', 'claude-code', 'codex-mcp-client', 'Claude', 'My Bank', ''].map(callsItself), ['Claude Code', 'Claude Code', 'Codex', undefined, undefined, undefined]);
  assert.equal(callsItself(clientId('Claude Code (docs)')), 'Claude Code');
  assert.equal(callsItself(clientId('Codex')), 'Codex');
  assert.equal(callsItself(clientId('Evil')), undefined);
  const me = (await person('otto')).id;
  const { code, o } = await yes(me);
  const pass = (await passes.trade(code, o))!;
  await passes.name((await passes.holder(pass.work))!.line, 'Claude Code');
  const next = (await passes.renew(pass.renew, o.client))!;
  assert.equal((await passes.holder(next.work))!.app, 'Claude Code');
  assert.deepEqual((await passes.list(me)).map((a) => a.app), ['Claude Code']);
});
test('mistakes of an app are answered in words', async () => {
  const me = (await person('hugo')).id;
  const [one] = await docs('aaaa00000000000b', 'https://mug.example/docs');
  assert.match((await use(me, 'correct_lesson', { lesson: one, steps: [{ nr: 1, ...STEPS[0] }] })).text, /Hand in the whole lesson first/);
  assert.match((await use(me, 'get_lesson', { docs: 'nothing' })).text, /does not have these docs/);
  assert.match((await use(me, 'save_lesson', { lesson: 'nothing', title: 'x', steps: STEPS })).text, /no lesson with this id/);
  const bad = await use(me, 'open_docs', { link: 'http://169.254.169.254/latest' });
  assert.ok(bad.wrong, 'addresses inside of a network stay closed');
  // If everybody has the lesson already, theirs does not take its place.
  await store.saveTalk({ lesson: one, lang: 'en', style: 'story', hash: 'h1', state: 'ready', model: 'x', made: 1, talk: { title: 'ours' } });
  for (const [name, args] of [['get_lesson', { docs: 'aaaa00000000000b', lesson: one }], ['save_lesson', { lesson: one, title: 'x', steps: STEPS }]] as const) assert.match((await use(me, name, args)).text, /Everybody has this lesson already/);
  assert.equal(await store.talk(ownName(one, me), 'en', 'story'), undefined);
});
test('an app needs a place for new docs too', async () => {
  const me = (await person('kira')).id;
  const [[a, b], [c]] = [await docs('aaaa00000000000d', 'https://cup.example/docs'), await docs('aaaa00000000000e', 'https://pan.example/docs')];
  const write = (lesson: string) => use(me, 'save_lesson', { lesson, title: 'Heating', steps: STEPS });
  Object.assign(process.env, { RAZORPAY_ID: 'rzp_test_1', RAZORPAY_SECRET: 'x' });
  try {
    assert.ok(!(await use(me, 'get_lesson', { docs: 'aaaa00000000000d' })).wrong);
    assert.equal((await people.plans.room(me, true)).used, 0, 'reading takes nothing');
    for (const one of [a, b]) assert.ok(!(await write(one)).wrong);
    assert.equal((await people.plans.room(me, true)).used, 1);
    for (const said of [await use(me, 'get_lesson', { docs: 'aaaa00000000000e' }), await write(c)]) assert.ok(said.wrong && said.text.includes(`${SITE}/pricing`), said.text);
    assert.equal(await store.talk(ownName(c, me), 'en', 'story'), undefined);
    assert.ok(!(await use(me, 'open_docs', { link: 'aaaa00000000000e' })).wrong, 'looking is free');
  } finally {
    delete process.env.RAZORPAY_ID;
    delete process.env.RAZORPAY_SECRET;
  }
});
test('a file of somebody else is not there for an app', async () => {
  const [a, b] = [(await person('ida')).id, (await person('jan')).id];
  const [one] = await docs('aaaa00000000000c', 'secret.pdf');
  await people.own('aaaa00000000000c', a);
  assert.match((await use(a, 'get_lesson', { docs: 'aaaa00000000000c' })).text, /96 degrees/);
  for (const [name, args] of [['get_lesson', { docs: 'aaaa00000000000c' }], ['save_lesson', { lesson: one, title: 'x', steps: STEPS }], ['open_docs', { link: 'aaaa00000000000c' }]] as const) {
    const said = await use(b, name, args);
    assert.ok(said.wrong && !/96|Kettle/.test(said.text), `${name}: ${said.text}`);
  }
});
