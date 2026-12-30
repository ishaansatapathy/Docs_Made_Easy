// Records the sample lessons with ElevenLabs and works out when every word is said.
// Usage: npm run voice                      all lessons but the ones in KEEP
//        npm run voice -- rust-story-en     only these
// The answer of ElevenLabs is kept in art/raw/voice. A lesson costs again only if its text, voice or model changes.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

// The lessons are written for Next, without the ending in their imports. Node wants it.
registerHooks({ resolve: (name, context, next) => next(name.startsWith('.') && !/\.\w+$/.test(name) ? `${name}.ts` : name, context) });
const { LESSONS } = await import('../lib/class/index.ts');
const { read } = await import('../lib/class/types.ts');
const { markOf, pausesFor } = await import('./pauses.mjs');

/**
 * One voice for each way of teaching. The ids in .env are the teachers' own voices, copied with their written yes (kept in voices/).
 * Without them: voices from the ElevenLabs library. VOICE_STORY_EN and VOICE_PROBLEM_EN are only needed if English gets a voice of its own.
 */
const { VOICE_STORY, VOICE_STORY_EN, VOICE_PROBLEM, VOICE_PROBLEM_EN } = process.env;
const story = VOICE_STORY || '3AMU7jXQuQa3oRvRqUmb';
const problem = VOICE_PROBLEM || 'khoiAaAS0HXgHQiclUe4';
const VOICES = { story: { hi: story, en: VOICE_STORY_EN || story }, problem: { hi: problem, en: VOICE_PROBLEM_EN || problem } };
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
const WHO = { story: { en: 'enh', hi: 'hih' }, problem: { en: 'enp', hi: 'hip' } };
const RATE = 44100;

const RAW = new URL('../art/raw/voice/', import.meta.url);
const OUT = new URL('../public/lesson/', import.meta.url);
const TIMES = new URL('../lib/class/timing.json', import.meta.url);
mkdirSync(RAW, { recursive: true });
mkdirSync(OUT, { recursive: true });
const path = (url) => decodeURIComponent(url.pathname).replace(/^\/(\w:)/, '$1');
const ff = (args, input) => new Promise((ok, no) => {
  const run = spawn('ffmpeg', ['-v', 'error', ...args]);
  const out = [];
  let why = '';
  run.stdout.on('data', (d) => out.push(d));
  run.stderr.on('data', (d) => (why += d));
  run.on('error', no);
  run.on('close', (code) => (code ? no(new Error(`ffmpeg: ${why.slice(0, 400)}`)) : ok(Buffer.concat(out))));
  run.stdin.on('error', () => undefined);
  run.stdin.end(input);
});
/** Runs work on every item of a list, a few at the same time. */
const each = (list, many, work) => {
  const queue = [...list];
  return Promise.all(Array.from({ length: many }, async () => {
    for (let item = queue.shift(); item; item = queue.shift()) await work(item);
  }));
};
let paid = 0;

const order = (text, lang) => ({ text, model_id: MODEL[lang], voice_settings: SETTINGS[lang] });
const fileOf = (body, voice) => new URL(`${createHash('sha256').update(voice + JSON.stringify(body)).digest('hex').slice(0, 24)}.json`, RAW);
const cache = (text, voice, lang) => fileOf(order(text, lang), voice);
const speak = (text, voice, lang) => ask(order(text, lang), voice);
async function ask(body, voice) {
  const file = fileOf(body, voice);
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  for (let go = 1; ; go++) {
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}/with-timestamps?output_format=mp3_44100_128`, {
      method: 'POST', headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY, 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
    if (res.ok) {
      paid += Number(res.headers.get('character-cost') ?? 0);
      const answer = await res.json();
      writeFileSync(file, JSON.stringify(answer));
      return answer;
    }
    const why = (await res.text()).slice(0, 300);
    // Busy, or the voice is just being added to the account: try again.
    if (go === 4 || ![409, 429].includes(res.status)) throw new Error(`ElevenLabs ${res.status}: ${why}`);
    await new Promise((r) => setTimeout(r, 2500));
  }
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

const times = existsSync(TIMES) ? JSON.parse(readFileSync(TIMES, 'utf8')) : {};
const only = process.argv.slice(2);
const lessons = Object.values(LESSONS).flatMap((d) => Object.values(d)).flatMap((l) => ['en', 'hi'].map((lang) => ({ l, lang, id: `${l.doc}-${l.style}-${lang}`, voice: VOICES[l.style][lang] })));
/** Takes that are good as they are, made with older settings. They are only recorded again when they are named. */
const KEEP = ['rust-story-en'];
const wanted = (j) => (only.length ? only.includes(j.id) : !KEEP.includes(j.id));

/** What the voice reads, how many words of it are shown in every step, and how long the pause after every word is. */
function script({ l, lang, id }) {
  const spoken = l.steps.map((s) => (lang === 'en' ? s.say.en.replace(/\{\w+\}/g, '') : s.say.hi[1]));
  const shown = l.steps.map((s) => read(lang === 'en' ? s.say.en : s.say.hi[0]).words.length);
  const steps = spoken.map((t) => read(t).words);
  steps.forEach((w, i) => {
    if (w.length !== shown[i]) throw new Error(`${id}, ${l.steps[i].name}: ${shown[i]} words are shown, ${w.length} are read`);
  });
  const words = steps.flat();
  const plan = pausesFor(words, WHO[l.style][lang], steps.length - 1);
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

/** Different breaths of the teachers, from their own recordings (voices/breaths.json). The Hinglish voices hardly breathe, and one breath again and again sounds like a machine. */
const BREATHS = new URL('../voices/breaths.json', import.meta.url);
const bank = existsSync(BREATHS) ? JSON.parse(readFileSync(BREATHS, 'utf8')) : {};
function breathsFor(style, all) {
  if (!bank[style]) return [];
  const loud = loudness(all) / bank[style].loud;
  return bank[style].breaths.map((s) => {
    const b = Buffer.from(s, 'base64');
    return new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)).map((v) => v * loud);
  });
}

async function build({ l, lang, id, voice }, { shown, want }, starts, all, air) {
  const { pcm, less } = phrase(all, starts, want, lang === 'hi' ? breathsFor(l.style, all) : air[voice]);
  const at = starts.map((t) => (t - less(t)) / TEMPO[lang]);
  const total = shown.reduce((a, b) => a + b, 0);
  if (at.length !== total) throw new Error(`${id}: ${total} words in the text, ${at.length} in the recording`);
  const end = pcm.length / 2 / RATE / TEMPO[lang];
  let k = 0;
  const steps = shown.map((n) => at.slice(k, (k += n)));
  times[id] = steps.map((w, i) => ({ start: +(w[0] - 0.05).toFixed(2), end: +(steps[i + 1] ? steps[i + 1][0] - 0.05 : end).toFixed(2), words: w.map((t) => +t.toFixed(2)) }));
  // The hum of a room under it: a voice between holes of perfect silence sounds pasted in.
  await ff(['-y', '-f', 's16le', '-ar', String(RATE), '-ac', '1', '-i', '-', '-f', 'lavfi', '-i', `anoisesrc=color=brown:amplitude=0.0022:sample_rate=${RATE}`,
    '-filter_complex', `[0:a]atempo=${TEMPO[lang]},highpass=f=70,loudnorm=I=-17:TP=-1.5:LRA=11,aresample=${RATE}[v];[v][1:a]amix=inputs=2:duration=first:normalize=0`, '-b:a', '96k', '-ac', '1', path(new URL(`${id}.mp3`, OUT))], pcm);
  console.log(`${id.padEnd(18)} ${total} words, ${end.toFixed(1)} s, ${Math.round((total / end) * 60)} words a minute`);
}
/**
 * Over a whole lesson the Hinglish voices get faster and stop pausing. So the best take of every step was chosen against the full recordings of the teachers.
 * takes.json: speed and seed for every step, or "whole" for a step that is taken from the recording in one go. It belongs to the texts as they are now.
 */
const TAKES = JSON.parse(readFileSync(new URL('./takes.json', import.meta.url), 'utf8'));
/** Seconds of pause after a sentence, a question and a comma, in turn: no two are the same. Hitesh lets a thought stand, Piyush only takes a short breath. */
const REST = { story: { s: [0.58, 0.44, 0.7, 0.5, 0.62], q: [0.6, 0.48], c: [0.28, 0.2, 0.34], step: 0.75 }, problem: { s: [0.28, 0.21, 0.34, 0.24], q: [0.32, 0.25], c: [0.14, 0.11, 0.17], step: 0.44 } };
const loudness = (all) => {
  const level = [];
  for (let i = 0; i + STEP < all.length; i += STEP) {
    let sum = 0;
    for (let k = i; k < i + STEP; k++) sum += all[k] * all[k];
    level.push(Math.sqrt(sum / STEP));
  }
  return level.sort((a, b) => a - b)[Math.floor(level.length * 0.9)];
};
async function fromTakes({ l, id, voice }, { text, want, shown }) {
  const say = l.steps.map((s) => s.say.hi[1]);
  const whole = TAKES[id].includes('whole') && (await ask(order(text, 'hi'), voice));
  const [wholeSound, wholeStarts] = whole ? [await sound(whole), wordTimes(whole.alignment)] : [];
  const parts = [];
  let first = 0;
  for (const [i, take] of TAKES[id].entries()) {
    const n = shown[i];
    if (take === 'whole') {
      const cut = (word) => (word ? Math.round(Math.max(0, (wholeStarts[word] ?? wholeSound.length / RATE + 0.15) - 0.15) * RATE) : 0);
      const [a, b] = [cut(first), cut(first + n)];
      parts.push({ all: wholeSound.slice(a, b), starts: wholeStarts.slice(first, first + n).map((s) => s - a / RATE), want: want.slice(first, first + n) });
    } else {
      const answer = await ask({ text: say[i], model_id: MODEL.hi, voice_settings: { ...SETTINGS.hi, speed: take.speed }, seed: take.seed, ...(i ? { previous_text: say[i - 1] } : {}), ...(say[i + 1] ? { next_text: say[i + 1] } : {}) }, voice);
      const turn = { s: i, q: i, c: i };
      const rest = REST[l.style];
      parts.push({ all: await sound(answer), starts: wordTimes(answer.alignment), want: read(say[i]).words.map((w) => (markOf(w) === 'n' ? 0.16 : rest[markOf(w)][turn[markOf(w)]++ % rest[markOf(w)].length])) });
    }
    parts.at(-1).want[n - 1] = REST[l.style].step;
    first += n;
  }
  // One after the other, all equally loud, with a little silence between them: phrase() gives it the right length.
  const loud = loudness(parts[0].all);
  const gap = Math.round(RATE * 0.3);
  const out = new Int16Array(parts.reduce((sum, p) => sum + p.all.length + gap, 0));
  const starts = [];
  let at = 0;
  for (const p of parts) {
    const k = loud / loudness(p.all);
    p.all.forEach((v, i) => (out[at + i] = Math.max(-32768, Math.min(32767, v * k))));
    starts.push(...p.starts.map((s) => s + at / RATE));
    at += p.all.length + gap;
  }
  return { all: out.slice(0, at - gap), starts, want: parts.flatMap((p) => p.want) };
}
// The subscription lets no more than three run at once.
const takes = [];
await each(lessons.filter((j) => wanted(j) || existsSync(cache(script(j).text, j.voice, j.lang))), 3, async (j) => {
  const text = script(j);
  if (TAKES[j.id]) {
    const { all, starts, want } = await fromTakes(j, text);
    takes.push({ j, text: { ...text, want }, starts, all });
    return;
  }
  const answer = await speak(text.text, j.voice, j.lang);
  takes.push({ j, text, starts: wordTimes(answer.alignment), all: await sound(answer) });
});
/** Every voice breathes with its own breath, from all of its recordings. */
const air = Object.fromEntries([...new Set(Object.values(VOICES).flatMap((v) => Object.values(v)))].map((v) => [v, takes.filter((t) => t.j.voice === v).flatMap((t) => breathsOf(t.all))]));
Object.entries(air).forEach(([v, b]) => console.log(`${v}: ${b.length} breaths found`));
await each(takes.filter((t) => wanted(t.j)), 4, (t) => build(t.j, t.text, t.starts, t.all, air));
writeFileSync(TIMES, JSON.stringify(times));
console.log(`${paid} credits paid now`);
