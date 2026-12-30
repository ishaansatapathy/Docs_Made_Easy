// Every company wants its question in another form. Here nobody is really asked: the requests are caught and looked at.
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { ai, AiError, type Ask } from '../engine/ai';
import { SHAPE } from '../engine/talk';

interface Call { url: string; headers: Headers; body: Record<string, any> }
const real = globalThis.fetch;
afterEach(() => { globalThis.fetch = real; });
/** Answers the requests one after the other. */
function answers(...list: { status?: number; text: string }[]): Call[] {
  const calls: Call[] = [];
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url instanceof Request ? url.url : url), headers: new Headers(init?.headers), body: JSON.parse(String(init?.body ?? '{}')) });
    const { status = 200, text } = list.shift() ?? { status: 500, text: 'nothing left' };
    // In small parts, as from the internet: they end in the middle of a line, and of a letter.
    const bytes = new TextEncoder().encode(text);
    const body = new ReadableStream<Uint8Array>({ start(c) { for (let i = 0; i < bytes.length; i += 23) c.enqueue(bytes.slice(i, i + 23)); c.close(); } });
    return new Response(body, { status, headers: { 'content-type': status === 200 ? 'text/event-stream' : 'application/json', 'retry-after': '0.01' } });
  }) as typeof fetch;
  return calls;
}
const ask = (more: Partial<Ask> = {}): Ask => ({ system: 'the rules', turns: [{ who: 'person', text: 'the docs' }, { who: 'ai', text: 'a lesson' }, { who: 'person', text: 'correct it' }], shape: SHAPE, ...more });
const chat = (...parts: string[]): string => [...parts.map((p) => ({ choices: [{ delta: { content: p } }] })), { choices: [{ delta: {}, finish_reason: 'stop' }] }, { choices: [], usage: { prompt_tokens: 90, completion_tokens: 12 } }].map((e) => `data: ${JSON.stringify(e)}\n\n`).join('') + 'data: [DONE]\n\n';
const kind = (k: AiError['kind']) => (e: unknown): boolean => e instanceof AiError && e.kind === k;

test('OpenAI: strict JSON, the key in the header, the answer as it grows', async () => {
  const calls = answers({ text: chat('{"title":"', 'पानी', '"}') });
  const seen: string[] = [];
  const got = await ai('openai', 'k-1').ask(ask({ onText: (t) => seen.push(t) }));
  assert.deepEqual([got.text, got.read, got.wrote], ['{"title":"पानी"}', 90, 12]);
  assert.equal(seen.at(-1), got.text);
  const [c] = calls;
  assert.equal(c!.url, 'https://api.openai.com/v1/chat/completions');
  assert.equal(c!.headers.get('authorization'), 'Bearer k-1');
  assert.equal(c!.body.response_format.json_schema.strict, true);
  assert.deepEqual(c!.body.messages.map((m: { role: string }) => m.role), ['system', 'user', 'assistant', 'user']);
  assert.ok(!('temperature' in c!.body));
});
test('Gemini: the same form at its own address', async () => {
  const calls = answers({ text: chat('{}') });
  assert.equal((await ai('google', 'k-2').ask(ask())).text, '{}');
  assert.equal(calls[0]!.url, 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions');
  assert.match(calls[0]!.body.model, /^gemini-/);
});
test('a field that a service does not know is left out', async () => {
  const calls = answers({ status: 400, text: '{"error":{"message":"Unrecognized request argument: reasoning_effort"}}' }, { text: chat('{}') });
  await ai('openrouter', 'k', 'some/model').ask(ask());
  assert.ok('reasoning_effort' in calls[0]!.body && !('reasoning_effort' in calls[1]!.body));
});
test('a wrong key and an empty account are said at once, a busy service is asked again', async () => {
  let calls = answers({ status: 401, text: '{"error":{"message":"Incorrect API key"}}' });
  await assert.rejects(ai('openai', 'bad').ask(ask()), kind('key'));
  assert.equal(calls.length, 1);
  calls = answers({ status: 429, text: '{"error":{"message":"You exceeded your current quota","code":"insufficient_quota"}}' });
  await assert.rejects(ai('openai', 'poor').ask(ask()), kind('key'));
  assert.equal(calls.length, 1);
  calls = answers({ status: 503, text: 'busy' }, { text: chat('{}') });
  await ai('openai', 'k').ask(ask());
  assert.equal(calls.length, 2);
  assert.throws(() => ai('openai', ''), kind('key'));
});
test('Anthropic: its own form, with the shape and the rules that are kept', async () => {
  const events = [
    { type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 30, cache_read_input_tokens: 60, cache_creation_input_tokens: 0, output_tokens: 1 } } },
    { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }, { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: '{"title":' } }, { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: '"Tea"}' } },
    { type: 'content_block_stop', index: 0 }, { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 9 } }, { type: 'message_stop' },
  ];
  const calls = answers({ text: events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('') });
  const got = await ai('anthropic', 'k-3').ask(ask());
  assert.deepEqual([got.text, got.read, got.wrote], ['{"title":"Tea"}', 90, 9]);
  const { url, headers, body } = calls[0]!;
  assert.match(url, /^https:\/\/api\.anthropic\.com\/v1\/messages/);
  assert.equal(headers.get('authorization'), 'Bearer k-3');
  assert.deepEqual(body.output_config.format, { type: 'json_schema', schema: SHAPE });
  assert.deepEqual(body.system[0].cache_control, { type: 'ephemeral' });
  for (const old of ['temperature', 'top_p', 'thinking', 'output_format']) assert.ok(!(old in body), old);
});
test('the AI on this computer: one question after the other', async () => {
  const line = (o: object): string => `${JSON.stringify(o)}\n`;
  const one = line({ message: { content: '{"a":' } }) + line({ message: { content: '1}' }, done: true, done_reason: 'stop', prompt_eval_count: 5, eval_count: 3 });
  const calls = answers({ text: one }, { text: one }, { text: line({ done: true, done_reason: 'length' }) });
  const own = ai('ollama', '');
  const [a, b] = await Promise.all([own.ask(ask()), own.ask(ask({ steps: 8 }))]);
  assert.deepEqual([a.text, b.text, a.read, a.wrote], ['{"a":1}', '{"a":1}', 5, 3]);
  assert.deepEqual(calls[0]!.body.format, SHAPE);
  assert.equal(calls[1]!.body.format.properties.steps.maxItems, 8);
  assert.equal(calls[0]!.headers.get('authorization'), null);
  await assert.rejects(own.ask(ask()), kind('long'));
});
