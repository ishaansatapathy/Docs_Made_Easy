// One way to ask any AI. The engine only says: here is the task, give me JSON of this shape. Which company answers is up to the person.
import Anthropic from '@anthropic-ai/sdk';
import { createHash } from 'node:crypto';
import { Breaker } from './limits';

export interface Turn { who: 'person' | 'ai'; text: string }
export interface Ask {
  system: string;
  turns: Turn[];
  /** The shape of the answer, as JSON schema. */
  shape: { [key: string]: unknown };
  /** The most steps in the answer. Only for the small model on the own computer: it does not know when to stop. */
  steps?: number;
  /** The most tokens of the answer, with the thinking. */
  most?: number;
  /** Gets everything that is written so far, again and again. */
  onText?: (text: string) => void;
  signal?: AbortSignal;
}
export interface Answer { text: string; model: string; read: number; wrote: number }
export interface Ai { company: Company; model: string; ask(q: Ask): Promise<Answer> }

/** The addresses are fixed. A free address from outside would let strangers send this server anywhere. */
export const COMPANIES = {
  openai: { name: 'OpenAI', url: 'https://api.openai.com/v1', model: 'gpt-6.2-sol' },
  google: { name: 'Google Gemini', url: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-3.8-flash' },
  anthropic: { name: 'Anthropic', url: 'https://api.anthropic.com', model: 'claude-opus-5-6' },
  openrouter: { name: 'OpenRouter (all others)', url: 'https://openrouter.ai/api/v1', model: '' },
  ollama: { name: 'Ollama (on this computer)', url: 'http://localhost:11434', model: 'qwen3.5:9b' },
} as const;
export type Company = keyof typeof COMPANIES;
export const isCompany = (s: unknown): s is Company => typeof s === 'string' && Object.hasOwn(COMPANIES, s);

/** What went wrong, in words for the person. busy: the same request may work later. */
export class AiError extends Error {
  readonly kind: 'key' | 'busy' | 'refused' | 'long' | 'broken';
  constructor(message: string, kind: AiError['kind']) {
    super(message);
    this.kind = kind;
  }
}
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const named = (c: Company): string => COMPANIES[c].name;

export function ai(company: Company, key: string, model?: string): Ai {
  const m = (model || COMPANIES[company].model).trim();
  if (!m) throw new AiError('Choose a model first.', 'key');
  if (!key && company !== 'ollama') throw new AiError(`${named(company)} needs a key.`, 'key');
  const ask = company === 'anthropic' ? anthropic : company === 'ollama' ? ollama : chat;
  const name = `${company} ${createHash('sha256').update(key).digest('hex').slice(0, 16)}`;
  return { company, model: m, ask: async (q) => {
    if (company !== 'ollama' && breaker.open(name)) throw new AiError(`${named(company)} is busy. Try again in a minute.`, 'busy');
    try {
      const answer = await ask(company, key, m, q);
      breaker.worked(name);
      return answer;
    } catch (e) {
      if (e instanceof AiError && e.kind === 'busy') breaker.failed(name);
      throw e;
    }
  } };
}
const breaker = new Breaker();
/** No answer may take longer. Without a limit a few that hang would keep all others waiting forever. The computer at home is slow, so it gets more. */
export const LONGEST: Record<'net' | 'home', number> = { net: 5 * 60_000, home: 20 * 60_000 };
/** Does it, but not longer than this. */
async function limited<T>(company: Company, q: Ask, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const late = AbortSignal.timeout(company === 'ollama' ? LONGEST.home : LONGEST.net);
  try {
    return await work(q.signal ? AbortSignal.any([q.signal, late]) : late);
  } catch (e) {
    if (late.aborted && !q.signal?.aborted) throw new AiError(`${named(company)} took too long. Try again.`, 'busy');
    throw e;
  }
}
/** Asks the second AI if the first one is busy or has no credits left. */
export const either = (first: Ai, second: Ai): Ai => ({ ...first, ask: (q) => first.ask(q).catch((e: unknown) => {
  if (e instanceof AiError && (e.kind === 'busy' || e.kind === 'key')) return second.ask(q);
  throw e;
}) });
/** Our own key, if there is one in the settings of the server. While we build, the AI on this computer takes its place. */
export function ours(): Ai | undefined {
  // An empty line in .env means: not set.
  const { AI_MODEL, GEMINI_API_KEY } = process.env;
  const AI_COMPANY = process.env.AI_COMPANY || (process.env.NODE_ENV === 'development' ? 'ollama' : '');
  // The key that already draws our pictures is only used for lessons if AI_COMPANY says so.
  const key = process.env.AI_KEY || (AI_COMPANY === 'google' && GEMINI_API_KEY) || '';
  if (!isCompany(AI_COMPANY) || !(key || AI_COMPANY === 'ollama')) return undefined;
  const first = ai(AI_COMPANY, key, AI_MODEL || undefined);
  const { AI2_COMPANY, AI2_KEY, AI2_MODEL } = process.env;
  return isCompany(AI2_COMPANY) && AI2_KEY ? either(first, ai(AI2_COMPANY, AI2_KEY, AI2_MODEL || undefined)) : first;
}

/** What a status means for the person. */
function failed(company: Company, status: number, said: string): AiError {
  const why = said.replace(/\s+/g, ' ').trim().slice(0, 200);
  if (status === 401 || status === 403) return new AiError(`${named(company)} does not accept this key.`, 'key');
  if (status === 402 || /quota|credit|billing|insufficient/i.test(why)) return new AiError(`This ${named(company)} key has no credits left.`, 'key');
  if (status === 404) return new AiError(`${named(company)} does not know this model.`, 'key');
  if (status === 429 || status >= 500) return new AiError(`${named(company)} is busy. Try again in a minute.`, 'busy');
  return new AiError(`${named(company)} could not answer: ${why || status}`, 'broken');
}
/** Sends a request, and tries again when the other side is busy. */
async function send(company: Company, url: string, key: string, body: object, signal?: AbortSignal): Promise<Response> {
  for (let n = 0; ; n++) {
    let res: Response | undefined;
    try {
      res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify(body), ...(signal ? { signal } : {}) });
    } catch (e) {
      if (signal?.aborted) throw e;
    }
    if (res?.ok) return res;
    const said = res ? await res.text().catch(() => '') : '';
    const later = !res || ((res.status === 429 || res.status >= 500) && !/insufficient_quota/.test(said));
    if (!later || n >= 2) throw res ? Object.assign(failed(company, res.status, message(said)), { said, status: res.status }) : new AiError(company === 'ollama' ? 'Ollama is not running on this computer.' : `${named(company)} cannot be reached.`, 'busy');
    // Not all at the same moment, or they would push it over again.
    await wait(Math.min(20, Number(res?.headers.get('retry-after')) || 1.5 * 3 ** n) * 1000 * (0.75 + Math.random() / 2));
  }
}
/** The words of the error, wherever the company puts them. */
function message(said: string): string {
  try {
    const e = JSON.parse(said) as { error?: { message?: string } | string } | { error?: { message?: string } }[];
    const { error } = (Array.isArray(e) ? e[0] : e) ?? {};
    return typeof error === 'string' ? error : error?.message ?? said;
  } catch {
    return said;
  }
}
async function* lines(res: Response): AsyncGenerator<string> {
  let rest = '';
  for await (const part of res.body!.pipeThrough(new TextDecoderStream())) {
    const all = (rest + part).split('\n');
    rest = all.pop()!;
    yield* all;
  }
  if (rest) yield rest;
}

/** The chat format that OpenAI began and most others understand too. */
const chat = (company: Company, key: string, model: string, q: Ask): Promise<Answer> => limited(company, q, (signal) => talk(company, key, model, q, signal));
async function talk(company: Company, key: string, model: string, q: Ask, signal: AbortSignal): Promise<Answer> {
  const body: Record<string, unknown> = {
    model, stream: true, stream_options: { include_usage: true },
    messages: [{ role: 'system', content: q.system }, ...q.turns.map((t) => ({ role: t.who === 'ai' ? 'assistant' : 'user', content: t.text }))],
    response_format: { type: 'json_schema', json_schema: { name: 'answer', strict: true, schema: q.shape } },
    reasoning_effort: 'low', max_completion_tokens: q.most ?? 12000,
  };
  let res: Response | undefined;
  while (!res) {
    try {
      res = await send(company, `${COMPANIES[company].url}/chat/completions`, key, body, signal);
    } catch (e) {
      // Not every service knows every field. It names the one it does not know, so that one is left out.
      const { said = '', status } = e as { said?: string; status?: number };
      const field = status === 400 || status === 422 ? ['reasoning_effort', 'stream_options', 'max_completion_tokens', 'response_format'].find((f) => f in body && said.includes(f)) : undefined;
      if (!field) throw e;
      delete body[field];
    }
  }
  const out: Answer = { text: '', model, read: 0, wrote: 0 };
  let why = '';
  for await (const line of lines(res)) {
    if (!line.startsWith('data:') || line.includes('[DONE]')) continue;
    const e = JSON.parse(line.slice(5)) as { error?: { message?: string }; choices?: { delta?: { content?: string; refusal?: string }; finish_reason?: string }[]; usage?: { prompt_tokens: number; completion_tokens: number } };
    if (e.error) throw new AiError(`${named(company)} stopped: ${e.error.message ?? 'no reason given'}`, 'broken');
    const c = e.choices?.[0];
    if (c?.delta?.refusal) throw new AiError(`${named(company)} did not want to write this lesson.`, 'refused');
    if (c?.delta?.content) {
      out.text += c.delta.content;
      q.onText?.(out.text);
    }
    why = c?.finish_reason ?? why;
    if (e.usage) Object.assign(out, { read: e.usage.prompt_tokens, wrote: e.usage.completion_tokens });
  }
  if (why === 'length') throw new AiError('The answer was too long.', 'long');
  if (why === 'content_filter') throw new AiError(`${named(company)} did not want to write this lesson.`, 'refused');
  return out;
}

/** There is one graphics card, so one lesson after the other. */
let turn: Promise<unknown> = Promise.resolve();
function ollama(company: Company, _key: string, model: string, q: Ask): Promise<Answer> {
  const mine = turn.then(() => limited(company, q, (signal) => local(company, model, q, signal)));
  turn = mine.catch(() => undefined);
  return mine;
}
/** A model on the own computer. Its own address, because only there one can say how much it may read. */
async function local(company: Company, model: string, q: Ask, signal: AbortSignal): Promise<Answer> {
  const { properties } = q.shape as { properties?: { steps?: object } };
  const format = q.steps && properties?.steps ? { ...q.shape, properties: { ...properties, steps: { ...properties.steps, maxItems: q.steps } } } : q.shape;
  const res = await send(company, `${COMPANIES.ollama.url}/api/chat`, '', {
    model, stream: true, think: false, format, keep_alive: '1m', options: { num_ctx: 12288, num_predict: q.most ?? 6000, temperature: 0.4 },
    messages: [{ role: 'system', content: q.system }, ...q.turns.map((t) => ({ role: t.who === 'ai' ? 'assistant' : 'user', content: t.text }))],
  }, signal);
  const out: Answer = { text: '', model, read: 0, wrote: 0 };
  for await (const line of lines(res)) {
    if (!line.trim()) continue;
    const e = JSON.parse(line) as { error?: string; message?: { content?: string }; done?: boolean; done_reason?: string; prompt_eval_count?: number; eval_count?: number };
    if (e.error) throw new AiError(`Ollama stopped: ${e.error}`, 'broken');
    if (e.message?.content) {
      out.text += e.message.content;
      q.onText?.(out.text);
    }
    if (e.done) Object.assign(out, { read: e.prompt_eval_count ?? 0, wrote: e.eval_count ?? 0 });
    if (e.done_reason === 'length') throw new AiError('The answer was too long.', 'long');
  }
  return out;
}

/** These models can hand a question they decline to another model of the same company. */
const SECOND = /^claude-(fable-5-[12]|opus-5(-[56])?|sonnet-5-[56])$/;
const anthropic = (company: Company, key: string, model: string, q: Ask): Promise<Answer> => limited(company, q, (signal) => claude(company, key, model, q, signal));
async function claude(company: Company, key: string, model: string, q: Ask, signal: AbortSignal): Promise<Answer> {
  const client = new Anthropic({ apiKey: key, authToken: null, maxRetries: 2 });
  try {
    const stream = client.beta.messages.stream({
      model, max_tokens: q.most ?? 16000,
      // The rules are the same for every lesson, so they are read only once.
      system: [{ type: 'text', text: q.system, cache_control: { type: 'ephemeral' } }],
      messages: q.turns.map((t) => ({ role: t.who === 'ai' ? 'assistant' as const : 'user' as const, content: t.text })),
      output_config: { format: { type: 'json_schema', schema: q.shape }, ...(/-[5-9](-\d+)?$/.test(model) ? { effort: 'medium' as const } : {}) },
      ...(SECOND.test(model) ? { betas: ['server-side-fallback-2026-07-01' as const], fallbacks: 'default' as const } : {}),
    }, { signal });
    stream.on('text', (_, all) => q.onText?.(all));
    const m = await stream.finalMessage();
    if (m.stop_reason === 'refusal') throw new AiError('Anthropic did not want to write this lesson.', 'refused');
    if (m.stop_reason === 'max_tokens') throw new AiError('The answer was too long.', 'long');
    if (m.stop_reason !== 'end_turn') throw new AiError('The answer did not have the right shape.', 'broken');
    const text = m.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).at(-1) ?? '';
    return { text, model: m.model, read: m.usage.input_tokens + (m.usage.cache_read_input_tokens ?? 0) + (m.usage.cache_creation_input_tokens ?? 0), wrote: m.usage.output_tokens };
  } catch (e) {
    if (e instanceof AiError || signal.aborted) throw e;
    if (e instanceof Anthropic.APIConnectionError) throw new AiError(`${named(company)} cannot be reached.`, 'busy');
    if (e instanceof Anthropic.APIError) throw failed(company, e.status ?? 500, e.message);
    throw e;
  }
}

/** Tries a key and gives back the models it can use. */
export async function models(company: Company, key: string): Promise<string[]> {
  if (company === 'anthropic') {
    const client = new Anthropic({ apiKey: key, authToken: null, maxRetries: 1 });
    try {
      const out: string[] = [];
      for await (const m of client.models.list()) out.push(m.id);
      return out;
    } catch (e) {
      if (e instanceof Anthropic.APIConnectionError) throw new AiError(`${named(company)} cannot be reached.`, 'busy');
      if (e instanceof Anthropic.APIError) throw failed(company, e.status ?? 500, e.message);
      throw e;
    }
  }
  const { url } = COMPANIES[company];
  const res = await fetch(company === 'ollama' ? `${url}/api/tags` : `${url}/models`, { headers: key ? { authorization: `Bearer ${key}` } : {}, signal: AbortSignal.timeout(15000) }).catch(() => undefined);
  if (!res) throw new AiError(company === 'ollama' ? 'Ollama is not running on this computer.' : `${named(company)} cannot be reached.`, 'busy');
  if (!res.ok) throw failed(company, res.status === 400 ? 401 : res.status, message(await res.text()));
  // OpenRouter shows its models to everybody, so the key itself is asked for too.
  if (company === 'openrouter') {
    const own = await fetch(`${url}/key`, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15000) }).catch(() => undefined);
    if (own && !own.ok) throw failed(company, own.status, '');
  }
  const all = (await res.json()) as { data?: { id: string }[]; models?: { name: string }[] };
  const ids = (all.data?.map((m) => m.id.replace(/^models\//, '')) ?? all.models?.map((m) => m.name) ?? []);
  return ids.filter((id) => !/embed|tts|whisper|audio|image|realtime|moderation|transcri|veo|imagen|sora|dall|live|robotics|aqa/i.test(id));
}
