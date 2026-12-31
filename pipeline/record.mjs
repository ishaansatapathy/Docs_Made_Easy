// Records one lesson and works out when every word is said. Our own voices speak it (own), they cost nothing. ElevenLabs is only there for a server without them.
// record() gives the sound and the times back, cost() says before what it would take. Both only know the texts they get: no lesson, no file of the page.
// Every answer of ElevenLabs is kept in art/raw/voice. The same text with the same voice never costs twice, also after a mistake half way.
// Needs ffmpeg, our own voices (VOICE_URL) or ELEVENLABS_API_KEY, and the project folder as the working folder.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { own, OWN, TRAINED } from './own.mjs';
import { markOf, pausesFor } from './pauses.mjs';

/**
 * One voice for each way of teaching. The ids in .env are the teachers' own voices, copied with their written yes (kept in voices/).
 * Without them: voices from the ElevenLabs library. VOICE_STORY_EN and VOICE_PROBLEM_EN are only needed if English gets a voice of its own.
 */
const { VOICE_STORY, VOICE_STORY_EN, VOICE_PROBLEM, VOICE_PROBLEM_EN, VOICE_SOFT, VOICE_SOFT_EN } = process.env;
const story = VOICE_STORY || '3AMU7jXQuQa3oRvRqUmb';
const problem = VOICE_PROBLEM || 'khoiAaAS0HXgHQiclUe4';
const VOICES = { story: { hi: story, en: VOICE_STORY_EN || story }, problem: { hi: problem, en: VOICE_PROBLEM_EN || problem }, soft: { hi: VOICE_SOFT, en: VOICE_SOFT_EN || VOICE_SOFT } };
/** Whether somebody speaks for this way of teaching. The soft one has no voice as long as nobody was chosen for it. */
export const speaks = (style, lang) => !!(own(style, lang) || VOICES[style][lang]);
/** Hinglish has a model of its own: with v4 the voices were too high, sang in the middle and stopped too often. v2 does not know notes in [..]: it would read them. */
const MODEL = { en: 'eleven_v4', hi: 'eleven_multilingual_v2' };
/** Steady and low-key came closest to the lectures in trials: other settings sing too much. */
const SETTINGS = { en: { stability: 1, similarity_boost: 0.8 }, hi: { stability: 0.3, similarity_boost: 0.85, style: 0.4, use_speaker_boost: true } };
/** Said to the voice in front of every lesson, and again before every new thought: over a whole lesson it forgets. */
const MANNER = { en: '[low-key, matter-of-fact, quiet voice, natural Indian English accent]', hi: '' };
const AGAIN = { en: '[inhales] [low-key]', hi: '' };
/** Teachers talk faster and in longer runs than a voice that reads, and they breathe. The numbers come from teaching/delivery.json. */
const TEMPO = { en: 1.05, hi: 1 };
/** Seconds between two words where the teacher would not stop: without a mark, and with one. And before a new thought, where he always does. */
const PAUSE = { none: 0.09, mark: 0.15, step: 0.6 };
/** Whose pauses a lesson takes: the language and the teacher, as in teaching/rhythm.json. */
const WHO = { story: { en: 'enh', hi: 'hih' }, problem: { en: 'enp', hi: 'hip' }, soft: { en: 'enh', hi: 'hih' } };
/** Over a whole lesson the Hinglish voices get faster and stop pausing, so they record it step by step. The speed and seed that came closest to the teachers most often. */
const TAKE = { story: { speed: 0.92, seed: 3 }, problem: { speed: 0.94, seed: 2 }, soft: { speed: 0.88, seed: 3 } };
/** Seconds of pause after a sentence, a question and a comma, in turn: no two are the same. Hitesh lets a thought stand, Piyush only takes a short breath. */
const REST = { story: { s: [0.58, 0.44, 0.7, 0.5, 0.62], q: [0.6, 0.48], c: [0.28, 0.2, 0.34], step: 0.75 }, problem: { s: [0.28, 0.21, 0.34, 0.24], q: [0.32, 0.25], c: [0.14, 0.11, 0.17], step: 0.44 }, soft: { s: [0.66, 0.52, 0.8, 0.6], q: [0.85, 0.7], c: [0.3, 0.24, 0.36], step: 0.9 } };
/** Credits for one character of text, for both models. Measured with what ElevenLabs charged. */
const PRICE = 0.4;
/** The subscription lets no more than three recordings run at once. */
const MANY = 3;
const RATE = 44100;

const inside = (...name) => join(/* turbopackIgnore: true */ process.cwd(), ...name);
const RAW = inside('art', 'raw', 'voice');
const ff = (args, input) => new Promise((ok, no) => {
  const run = spawn('ffmpeg', ['-v', 'error', ...args], { timeout: 180_000 });
  const out = [];
  let why = '';
  run.stdout.on('data', (d) => out.push(d));
  run.stderr.on('data', (d) => (why += d));
  run.on('error', no);
  run.on('close', (code) => (code !== 0 ? no(new Error(`ffmpeg: ${why.slice(0, 400)}`)) : ok(Buffer.concat(out))));
  run.stdin.on('error', () => undefined);
  run.stdin.end(input);
});

/** A text without the notes in [..] and the {names}. */
const clean = (text) => text.replace(/\[[^\]]*\]/g, ' ').replace(/\{\w+\}/g, '');
/** The words of a text, the same as read() in lib/class/types.ts. */
const wordsOf = (text) => clean(text).split(/\s+/).filter(Boolean);
const order = (text, lang) => ({ text, model_id: MODEL[lang], voice_settings: SETTINGS[lang] });
/** The order of the fields counts: another order is another name, and the recording would cost again. */
const fileOf = (body, voice) => join(RAW, `${createHash('sha256').update(voice + JSON.stringify(body)).digest('hex').slice(0, 24)}.json`);

let running = 0;
const waiting = [];
/** Recordings on their way. Two people who open the same new lesson at once pay for one. */
const coming = new Map();
async function ask(body, voice, bill) {
  const file = fileOf(body, voice);
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  if (!coming.has(file)) coming.set(file, send(body, voice, file, bill).finally(() => coming.delete(file)));
  return coming.get(file);
}
async function send(body, voice, file, bill) {
  if (!process.env.ELEVENLABS_API_KEY) throw new Error('ELEVENLABS_API_KEY is missing in .env');
  if (running >= MANY) await new Promise((go) => waiting.push(go));
  else running++;
  try {
    for (let go = 1; ; go++) {
      const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}/with-timestamps?output_format=mp3_44100_128`, {
        method: 'POST', headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(240_000),
      });
      if (res.ok) {
        bill.paid += Number(res.headers.get('character-cost') ?? 0);
        const answer = await res.json();
        mkdirSync(RAW, { recursive: true });
        // First under another name: half a file would be broken forever, and it is paid.
        writeFileSync(`${file}.part`, JSON.stringify(answer));
        renameSync(`${file}.part`, file);
        return answer;
      }
      const why = (await res.text()).slice(0, 300);
      // Busy, or the voice is just being added to the account: try again.
      if (go === 4 || ![409, 429, 500, 502, 503].includes(res.status)) throw new Error(`ElevenLabs ${res.status}: ${why}`);
      await new Promise((r) => setTimeout(r, 2000 * go * (0.75 + Math.random() / 2)));
    }
  } finally {
    // The next one takes the place, or it is free.
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
}

/** The same from our own voice. It answers line by line, so the connection lives as long as it works. */
async function askOwn(body) {
  const file = fileOf(body, 'own');
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  if (!coming.has(file)) coming.set(file, sendOwn(body, file).finally(() => coming.delete(file)));
  return coming.get(file);
}
async function sendOwn(body, file) {
  const res = await fetch(`${OWN}/record`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(1_800_000) });
  if (!res.ok) throw new Error(`Our voice ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const last = JSON.parse((await res.text()).trim().split('\n').at(-1));
  if (!last.steps) throw new Error(`Our voice: ${last.wrong ?? 'it stopped in the middle'}`);
  mkdirSync(RAW, { recursive: true });
  writeFileSync(`${file}.part`, JSON.stringify(last));
  renameSync(`${file}.part`, file);
  return last;
}

/** When every word begins, without the notes in [..]. */
function wordTimes({ characters, character_start_times_seconds: at }) {
  const out = [];
  let note = false;
  let inside = false;
  characters.forEach((c, i) => {
    if (c === '[') note = true;
    if (note || /\s/.test(c)) inside = false;
    else if (!inside) {
      out.push(at[i]);
      inside = true;
    }
    if (c === ']') note = false;
  });
  return out;
}

const STEP = Math.round(RATE * 0.01);
/** The pauses of a recording in steps of 10 ms, and the breath in each of them: a soft hiss, well over the silence and well under the voice. */
function pauses(all) {
  const n = Math.floor(all.length / STEP);
  const level = new Float64Array(n);
  const hiss = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let k = i * STEP; k < (i + 1) * STEP; k++) {
      sum += all[k] * all[k];
      if (k && all[k] < 0 !== all[k - 1] < 0) hiss[i]++;
    }
    level[i] = Math.sqrt(sum / STEP);
  }
  const loud = level.toSorted()[Math.floor(n * 0.9)];
  const floor = level.filter((v) => v < loud * 0.07).toSorted()[Math.floor(level.filter((v) => v < loud * 0.07).length * 0.15)];
  const out = [];
  let from = -1;
  for (let i = 0; i <= n; i++) {
    const quiet = i < n && level[i] < loud * 0.07;
    if (quiet && from < 0) from = i;
    if (quiet || from < 0) continue;
    let breath;
    for (let k = from + 3, start = -1; k <= i; k++) {
      const on = k < i && level[k] > floor * 1.8 && hiss[k] > 9;
      if (on && start < 0) start = k;
      if (on || start < 0) continue;
      if (k - start >= 12 && (!breath || k - start > breath[1] - breath[0])) breath = [start, k];
      start = -1;
    }
    out.push({ a: from, b: i, breath, edge: from === 0 || i === n });
    from = -1;
  }
  return out;
}

/** Whole breaths that stand free between two words. */
const breathsOf = (all) => pauses(all).filter(({ a, b, breath, edge }) => !edge && breath && breath[0] - a >= 5 && b - breath[1] >= 1 && breath[1] - breath[0] >= 17 && breath[1] - breath[0] <= 48)
  .map(({ breath }) => all.slice(breath[0] * STEP, breath[1] * STEP));

/** Gives every pause the length the teacher would give it. want: seconds after every word. own: breaths of the same voice for the pauses it forgot. */
function phrase(all, starts, want, own) {
  /** What changes, in samples: from here, this much is taken out, this much silence comes in. */
  const edits = [];
  let turn = 0;
  for (const { a, b, breath, edge } of pauses(all)) {
    const word = starts.findLastIndex((t) => t * 100 < (a + b) / 2);
    const planned = want[word] ?? PAUSE.step;
    const long = edge ? 10 : Math.round(planned * 100);
    const over = b - a - long;
    // Right after the last word, so that the breath before the next one stays whole.
    const at = a === 0 ? 0 : Math.min(a + 5, b - Math.max(over, 0));
    const real = !edge && planned >= 0.2;
    if (over >= 2) edits.push([at * STEP, over * STEP, 0]);
    // A pause that the voice made too short. Where it ran on without one, it stays that way.
    else if (real && over <= -2 && b - a >= 9) edits.push([at * STEP, 0, Math.min(-over, 45) * STEP]);
    // Nobody breathes in every single pause.
    if (!real || planned < 0.28 || breath || !own.length || ++turn % 6 === 0) continue;
    const room = (b - 3 - (over >= 2 ? at + over : at)) * STEP;
    // Short pause, short breath: only its end is heard.
    const air = own[turn % own.length].slice(-room);
    if (air.length < 12 * STEP) continue;
    const soft = 0.75 + ((turn * 7) % 4) * 0.08;
    const to = (b - 3) * STEP - air.length;
    const fade = STEP * 3;
    air.forEach((v, k) => (all[to + k] = Math.max(-32768, Math.min(32767, all[to + k] + v * soft * Math.min(1, k / fade, (air.length - k) / fade)))));
  }
  const parts = [];
  let at = 0;
  for (const [a, out, more] of edits) {
    const b = a + out;
    // A short fade on both sides, so that the joint is not heard.
    const fade = Math.min(260, a - at, all.length - b);
    for (let k = 0; k < fade; k++) {
      all[a - 1 - k] = Math.round((all[a - 1 - k] * k) / fade);
      all[b + k] = Math.round((all[b + k] * k) / fade);
    }
    parts.push(all.subarray(at, a), new Int16Array(more));
    at = b;
  }
  parts.push(all.subarray(at));
  return { pcm: Buffer.concat(parts.map((p) => Buffer.from(p.buffer, p.byteOffset, p.byteLength))), less: (t) => edits.reduce((sum, [a, out, more]) => sum + Math.min(Math.max(t * RATE - a, 0), out) - (t * RATE > a ? more : 0), 0) / RATE };
}

/** What the voice reads in one go, how many words of it are shown in every step, and how long the pause after every word is. */
function script({ style, lang, steps: list }) {
  const steps = list.map((s) => wordsOf(s.read));
  const shown = list.map((s) => wordsOf(s.shown).length);
  steps.forEach((w, i) => {
    if (!w.length || w.length !== shown[i]) throw new Error(`step ${i + 1}: ${shown[i]} words are shown, ${w.length} are read`);
  });
  const plan = pausesFor(steps.flat(), WHO[style][lang], steps.length - 1);
  let k = 0;
  const want = steps.flatMap((w) => w.map((word, i) => (i === w.length - 1 ? PAUSE.step : plan[k + i] || (markOf(word) === 'n' ? PAUSE.none : PAUSE.mark))).concat(((k += w.length), [])));
  // The marks tell the voice where to stop: a comma where the teacher would hold on in the middle of a sentence, no full stop where he would talk on.
  k = 0;
  const text = steps.map((w) => w.map((word, i) => {
    const pause = plan[k++];
    if (i === w.length - 1) return word;
    if (pause && markOf(word) === 'n') return `${word},`;
    return !pause && markOf(word) === 's' ? `${word.slice(0, -1)},` : word;
  }).join(' ')).join(`\n\n${AGAIN[lang]} `);
  return { shown, want, text: `${MANNER[lang]} ${text}`.trim() };
}
const sound = async (answer) => {
  const raw = await ff(['-i', '-', '-f', 's16le', '-ac', '1', '-ar', String(RATE), '-'], Buffer.from(answer.audio_base64, 'base64'));
  return new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
};

const loudness = (all) => {
  const level = [];
  for (let i = 0; i + STEP < all.length; i += STEP) {
    let sum = 0;
    for (let k = i; k < i + STEP; k++) sum += all[k] * all[k];
    level.push(Math.sqrt(sum / STEP));
  }
  return level.sort((a, b) => a - b)[Math.floor(level.length * 0.9)];
};
/** Different breaths of the teachers, from their own recordings (voices/breaths.json). The Hinglish voices hardly breathe, and one breath again and again sounds like a machine. */
const BREATHS = inside('voices', 'breaths.json');
const bank = existsSync(BREATHS) ? JSON.parse(readFileSync(BREATHS, 'utf8')) : {};
function breathsFor(style, all) {
  if (!bank[style]) return [];
  const loud = loudness(all) / bank[style].loud;
  return bank[style].breaths.map((s) => {
    const b = Buffer.from(s, 'base64');
    return new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)).map((v) => v * loud);
  });
}

/** Everything that has to be asked for, in the order of the steps. takes: "whole" for one recording of it all, or for every step its speed and seed, or "whole" for a step that is cut out of it. */
function orders({ style, lang, steps, takes = lang === 'hi' ? steps.map(() => TAKE[style]) : 'whole' }, { text }) {
  const say = steps.map((s) => clean(s.read));
  const whole = order(text, lang);
  if (takes === 'whole') return { whole };
  if (takes.length !== steps.length) throw new Error(`${steps.length} steps, ${takes.length} takes`);
  return {
    whole: takes.includes('whole') ? whole : undefined,
    steps: takes.map((take, i) => (take === 'whole' ? undefined : {
      text: say[i], model_id: MODEL[lang], voice_settings: { ...SETTINGS[lang], speed: take.speed }, seed: take.seed, ...(i ? { previous_text: say[i - 1] } : {}), ...(say[i + 1] ? { next_text: say[i + 1] } : {}),
    })),
  };
}

/** Gets the recording: the sound as it came, when every word begins in it, and the pause that every word should have after it. */
export async function take(input) {
  const { style, lang } = input;
  const plan = script(input);
  const ours = own(style, lang);
  if (ours) {
    const { steps } = await askOwn({ take: TRAINED, voice: ours, steps: input.steps.map((s) => wordsOf(s.read)) });
    return { ...joined(await Promise.all(steps.map(async (s) => ({ all: await sound({ audio_base64: s.audio }), starts: s.starts }))), PAUSE.step), style, lang, voice: ours, shown: plan.shown, paid: 0, ours: true };
  }
  const voice = VOICES[style][lang];
  const bill = { paid: 0 };
  const list = orders(input, plan);
  const [whole, ...answers] = await Promise.all([list.whole, ...(list.steps ?? [])].map((body) => body && ask(body, voice, bill)));
  const wholeSound = whole && (await sound(whole));
  const wholeStarts = whole && wordTimes(whole.alignment);
  const base = { style, lang, voice, shown: plan.shown, paid: bill.paid };
  if (!list.steps) return { ...base, all: wholeSound, starts: wholeStarts, want: plan.want };
  const rest = REST[style];
  const parts = [];
  let first = 0;
  for (const [i, n] of plan.shown.entries()) {
    if (!answers[i]) {
      const cut = (word) => (word ? Math.round(Math.max(0, (wholeStarts[word] ?? wholeSound.length / RATE + 0.15) - 0.15) * RATE) : 0);
      const [a, b] = [cut(first), cut(first + n)];
      parts.push({ all: wholeSound.slice(a, b), starts: wholeStarts.slice(first, first + n).map((s) => s - a / RATE), want: plan.want.slice(first, first + n) });
    } else {
      const turn = { s: i, q: i, c: i };
      parts.push({ all: await sound(answers[i]), starts: wordTimes(answers[i].alignment), want: wordsOf(input.steps[i].read).map((w) => (markOf(w) === 'n' ? 0.16 : rest[markOf(w)][turn[markOf(w)]++ % rest[markOf(w)].length])) });
    }
    parts.at(-1).want[n - 1] = rest.step;
    first += n;
  }
  // phrase() gives the silence between the steps its right length.
  return { ...base, ...joined(parts, 0.3), want: parts.flatMap((p) => p.want) };
}
/** One after the other, all equally loud, with a little silence between them, in seconds. */
function joined(parts, between) {
  const loud = loudness(parts[0].all);
  const gap = Math.round(RATE * between);
  const out = new Int16Array(parts.reduce((sum, p) => sum + p.all.length + gap, 0));
  const starts = [];
  let at = 0;
  for (const p of parts) {
    const k = loud / loudness(p.all);
    p.all.forEach((v, i) => (out[at + i] = Math.max(-32768, Math.min(32767, v * k))));
    starts.push(...p.starts.map((s) => s + at / RATE));
    at += p.all.length + gap;
  }
  return { all: out.slice(0, at - gap), starts };
}
/** Makes the lesson out of a take: the pauses and breaths of the teacher, the tempo, the loudness. air: breaths of the same voice, for the pauses it forgot. */
export async function mix({ style, lang, shown, all, starts, want, ours }, air = ours ? [] : breathsOf(all)) {
  const total = shown.reduce((a, b) => a + b, 0);
  if (starts.length !== total) throw new Error(`${total} words in the text, ${starts.length} in the recording`);
  // Our own voices have learnt the pauses, the breaths and the pace from the teachers themselves.
  const tempo = ours ? 1 : TEMPO[lang];
  const { pcm, less } = ours ? { pcm: Buffer.from(all.buffer, all.byteOffset, all.byteLength), less: () => 0 } : phrase(all, starts, want, lang === 'hi' ? breathsFor(style, all) : air);
  const at = starts.map((t) => (t - less(t)) / tempo);
  const end = pcm.length / 2 / RATE / tempo;
  let k = 0;
  const steps = shown.map((n) => at.slice(k, (k += n)));
  const time = steps.map((w, i) => ({ start: +(w[0] - 0.05).toFixed(2), end: +(steps[i + 1] ? steps[i + 1][0] - 0.05 : end).toFixed(2), words: w.map((t) => +t.toFixed(2)) }));
  // Into a file and not through a pipe: only then the mp3 says how long it is, and the words stay in time.
  const folder = mkdtempSync(join(tmpdir(), 'lesson-'));
  try {
    const file = join(folder, 'lesson.mp3');
    // The hum of a room under it: a voice between holes of perfect silence sounds pasted in.
    await ff(['-y', '-f', 's16le', '-ar', String(RATE), '-ac', '1', '-i', '-', '-f', 'lavfi', '-i', `anoisesrc=color=brown:amplitude=0.0022:sample_rate=${RATE}`,
      '-filter_complex', `[0:a]atempo=${tempo},highpass=f=70,loudnorm=I=-17:TP=-1.5:LRA=11,aresample=${RATE}[v];[v][1:a]amix=inputs=2:duration=first:normalize=0`, '-b:a', '96k', '-ac', '1', file], pcm);
    return { mp3: readFileSync(file), time };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/** Records a lesson. paid: the credits it took, 0 if every part of it was there already. */
export async function record(input) {
  const got = await take(input);
  return { ...(await mix(got)), paid: got.paid };
}
/** The credits that record() would take for the same lesson now. Asks nobody. */
export function cost(input) {
  if (own(input.style, input.lang)) return 0;
  const list = orders(input, script(input));
  const voice = VOICES[input.style][input.lang];
  return Math.ceil([list.whole, ...(list.steps ?? [])].reduce((sum, body) => sum + (body && !existsSync(fileOf(body, voice)) ? body.text.length * PRICE : 0), 0));
}
export { breathsOf };
