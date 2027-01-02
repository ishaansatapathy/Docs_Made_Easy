// The rented computer that speaks the lessons: it is turned on when a lesson waits, and only then.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, beforeEach, test } from 'node:test';

const folder = mkdtempSync(join(tmpdir(), 'machine-'));
Object.assign(process.env, { ENGINE_DATA: folder, ELEVENLABS_API_KEY: '', VOICE_URL: '', VOICE_KEY: 'a made-up word that is long enough for this test', VOICE_MACHINE: 'ap-southeast-2 i-0123456789abcdef0', AWS_ACCESS_KEY_ID: 'AKIDEXAMPLE', AWS_SECRET_ACCESS_KEY: 'made up' });
const { rented, signed, turnOn } = await import('../engine/machine');
const { brought, nextOrder, opened, speakThere, waking } = await import('../engine/studio');
const real = globalThis.fetch;
after(() => {
  globalThis.fetch = real;
  rmSync(folder, { recursive: true, force: true });
});
/** What AWS answers, and what it was asked. */
let asked: { url: string; body: string; head: Record<string, string> }[] = [];
let says: (() => Response)[] = [];
globalThis.fetch = (async (url: string, init: RequestInit) => {
  asked.push({ url, body: String(init.body), head: init.headers as Record<string, string> });
  return (says.shift() ?? (() => new Response('<StartInstancesResponse/>')))();
}) as typeof fetch;
const no = (code: string, status = 400) => () => new Response(`<Response><Errors><Error><Code>${code}</Code><Message>x</Message></Error></Errors></Response>`, { status });
const state = (): { seen: number; woken?: number } => (globalThis as unknown as { docsStudio: { seen: number; woken?: number } }).docsStudio;
beforeEach(() => {
  [asked, says] = [[], []];
  Object.assign(state(), { seen: 0, woken: 0 });
});
const order = (name: string) => ({ name, style: 'story' as const, lang: 'en' as const, steps: [{ shown: 'One.', read: 'One.' }] });
const mp3 = new Uint8Array(2000).fill(0x55).map((b, i) => [0x49, 0x44, 0x33][i] ?? b);
const time = [{ start: 0, end: 1, words: [0] }];

test('a request is signed like in the example of AWS', () => {
  const { authorization } = signed({ method: 'GET', host: 'iam.amazonaws.com', region: 'us-east-1', service: 'iam', query: 'Action=ListUsers&Version=2010-05-08', id: 'AKIDEXAMPLE', secret: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY', at: new Date('2015-08-30T12:36:00Z') });
  assert.match(authorization!, /Signature=5d672d79c15b13162d9279b0855cfba6789a8edb4c82c400e06b5924a6f2b5d7$/);
});
test('it only ever turns on the one computer, and never shows the key', async () => {
  assert.equal(await turnOn(), true);
  assert.equal(asked[0]!.url, 'https://ec2.ap-southeast-2.amazonaws.com/');
  assert.equal(asked[0]!.body, 'Action=StartInstances&InstanceId.1=i-0123456789abcdef0&Version=2016-11-15');
  assert.doesNotMatch(JSON.stringify(asked), /made up/);
  // What passes by itself is tried again, what never will is said.
  for (const code of ['IncorrectInstanceState', 'InsufficientInstanceCapacity']) {
    says = [no(code)];
    assert.equal(await turnOn(), false, code);
  }
  says = [no('UnauthorizedOperation', 403)];
  await assert.rejects(turnOn(), /UnauthorizedOperation/);
  says = [() => { throw new Error('no network'); }];
  assert.equal(await turnOn(), false);
});
test('without a name or a key there is none', () => {
  for (const [key, wrong] of [['VOICE_MACHINE', ''], ['VOICE_MACHINE', 'i-0123456789abcdef0'], ['VOICE_MACHINE', 'evil.example/ i-0123456789abcdef0'], ['AWS_SECRET_ACCESS_KEY', '']] as const) {
    const was = process.env[key];
    process.env[key] = wrong;
    assert.equal(rented(), false, `${key} ${wrong}`);
    process.env[key] = was;
  }
  assert.equal(rented(), true);
});
test('a lesson turns it on, waits until it is there, and a second one does not ask again', async () => {
  const [a, b] = [speakThere(order('a')), speakThere(order('b'))];
  assert.equal(asked.length, 1);
  assert.equal(waking(), true);
  assert.equal((await nextOrder(undefined, 0))!.name, 'a');
  assert.deepEqual([opened(), waking()], [true, false]);
  brought('a', mp3, time);
  assert.equal((await nextOrder(undefined, 0))!.name, 'b');
  brought('b', mp3, time);
  await Promise.all([a, b]);
  // It is still there, so the next lesson costs no call.
  const c = speakThere(order('c'));
  assert.equal(asked.length, 1);
  await nextOrder(undefined, 0);
  brought('c', mp3, time);
  await c;
});
test('if AWS has none free, we ask again, but not for ever', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: Date.now() });
  says = [no('InsufficientInstanceCapacity'), no('InsufficientInstanceCapacity')];
  const gone = assert.rejects(speakThere(order('d')), /studio is closed/);
  for (let s = 0; s < 120; s += 5) t.mock.timers.tick(5000);
  assert.ok(asked.length >= 3 && asked.length <= 5, String(asked.length));
  for (let s = 0; s < 840; s += 5) t.mock.timers.tick(5000);
  await gone;
});
test('if the key may not do it, nobody waits for a quarter of an hour', async () => {
  const log = console.error;
  console.error = () => undefined;
  says = [no('UnauthorizedOperation', 403)];
  await assert.rejects(speakThere(order('e')), /UnauthorizedOperation/).finally(() => (console.error = log));
});
