// The recorded voice of a lesson. Our own voices speak it for nothing, whenever somebody turns the voice on.
// Without them it costs credits of our account. So somebody is asked and sees the number: for this one lesson, or for all lessons of the docs together.
// That number is a limit: a lesson is recorded when somebody gets to it, and never more than was agreed. On a public server every day has a limit too.
import { mkdir, open, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Lang, Style, Timing } from '../lib/class/types';
import { spoken } from '../lib/pace';
import type { Speaker } from '../lib/speakers';
import { awake, FAR, own } from '../pipeline/own.mjs';
import { cost, record, speaks } from '../pipeline/record.mjs';
import { AiError, type Ai } from './ai';
import type { Answered } from './doubt';
import { LOCAL } from './http';
import { running, start } from './jobs';
import { Recent } from './limits';
import { aloud } from './aloud';
import { spelled } from './hindi';
import { hash, home, lessonOf, type LessonRow, type Store, type TalkRow } from './store';
import { rented } from './machine';
import { opened, speakThere, waking } from './studio';
import type { Written } from './write';

export type Voice =
  /** There is no voice on this server, or it has spoken enough for today. */
  | { state: 'off' }
  /** Not recorded yet. may: what was agreed for the docs is enough for it. cost: the credits it takes, or at most takes if it is not written yet (guess). note: why the last try did not work. */
  | { state: 'none'; may: boolean; cost: number; guess?: true; note?: string }
  /** waking: the computer that speaks it is only just starting. That takes some minutes. */
  | { state: 'recording'; waking?: true }
  | { state: 'ready'; audio: string; time: Timing[]; /** The voice speaks slowly in it. */ slow?: true };
/** The voice for all lessons of some docs. */
export type DocsVoice =
  | { state: 'off' }
  /** Our own voice. Nobody has to agree to anything, it is only turned on or off. */
  | { state: 'free' }
  | { state: 'ask' | 'on'; lessons: number; /** The credits that all lessons take at most from now on. */ most: number; /** What was agreed in all, and what of it is used. */ agreed: number; used: number; /** What our account still has this month, if the key may know it. */ left?: number };

const folder = (): string => join(home(), 'voice');
/** Credits that may be used in a day. While we build, whoever clicks is the one who pays. */
const LIMIT = LOCAL ? Infinity : Number(process.env.VOICE_PER_DAY || 0);
const place = globalThis as { docsNotes?: Recent<string>; docsCredits?: { at: number; left?: number } };
/** Why the last try of a recording did not work. */
const notes = (place.docsNotes ??= new Recent<string>(500));
const PAID = 'voice credits';

interface Script { /** The docs it belongs to. */ doc?: string; style: Style; lang: Lang; /** The voice that was chosen for a calm lesson. */ who?: Speaker; steps: string[]; /** For whoever wants it slow. */ slow?: true; /** The same words in the same voice, spoken in the same manner, have the same name. */ name: string }
/** Goes up when all recordings have to be made again, for example with other pauses. The sound of our own voices is kept, so that takes seconds. */
const MANNER = 4;
/** slow: only our own voices can do that. who: the voice for a calm lesson. */
export async function scriptOf(store: Store, row: TalkRow, { slow = false, who }: { slow?: boolean; who?: Speaker } = {}): Promise<Script> {
  const [style, lang, talk] = [row.style as Style, row.lang as Lang, row.talk as Written & Partial<Answered>];
  const steps = talk.talk.steps.map((s) => s.say);
  const doc = talk.doc ?? (await store.lesson(lessonOf(row.lesson)))?.doc;
  const one = style === 'soft' ? who : undefined;
  const calm = slow && !!own(style, lang, one);
  return { ...(doc ? { doc } : {}), ...(calm ? { slow: true } : {}), ...(one ? { who: one } : {}), style, lang, steps, name: hash(JSON.stringify([style, lang, steps, MANNER, ...(calm ? ['slow'] : []), ...(one ? [one] : [])])) };
}
const about = ({ style, lang, who, steps }: Script): number => cost({ style, lang, ...(who ? { who } : {}), steps: steps.map((s) => ({ shown: s, read: s })) });
const recorded = (s: Script): Promise<Timing[] | undefined> => readFile(join(folder(), `${s.name}.json`), 'utf8').then((t) => (JSON.parse(t) as { time: Timing[] }).time).catch(() => undefined);
/** Whether our own voices can speak now, or as soon as the rented computer is on. */
export const here = async (): Promise<boolean> => (FAR ? opened() || rented() : awake());
/** So many new lessons the rented computer may speak in a day. So nobody can keep it on all day and night. */
const SPOKEN = 'lessons spoken';
const enough = async (store: Store): Promise<boolean> => FAR && rented() && (await store.counted(SPOKEN)) >= Number(process.env.VOICE_LESSONS_PER_DAY || 100);
const silent = async (store: Store, { style, lang, who }: Pick<Script, 'style' | 'lang' | 'who'>, credits = 1): Promise<boolean> => own(style, lang, who) ? !(await here()) || (await enough(store)) : !process.env.ELEVENLABS_API_KEY || !speaks(style, lang) || (LIMIT < Infinity && (await store.counted(PAID)) + credits > LIMIT);

export async function voiceOf(store: Store, s: Script): Promise<Voice> {
  const time = await recorded(s);
  if (time) return { state: 'ready', audio: `/api/voice/${s.name}.mp3`, time, ...(s.slow ? { slow: true } : {}) };
  if (running(`voice ${s.name}`)) return { state: 'recording', ...(FAR && waking() ? { waking: true } : {}) };
  const credits = about(s);
  if (await silent(store, s, credits)) return { state: 'off' };
  const note = notes.get(s.name);
  const agreed = s.doc ? await store.voice(s.doc) : undefined;
  return { state: 'none', may: !own(s.style, s.lang, s.who) && !!agreed && agreed.used + credits <= agreed.most, cost: credits, ...(note ? { note } : {}) };
}
/** The same for a lesson that nobody has written yet. Nobody knows how long it will be, so this is the most it takes. */
export async function voiceSoon(store: Store, lesson: LessonRow, style: Style, lang: Lang): Promise<Voice> {
  if (await silent(store, { style, lang })) return { state: 'off' };
  if (own(style, lang)) return { state: 'none', may: false, cost: 0 };
  return { state: 'none', may: false, cost: Math.ceil((spoken(lesson.words) * WORD[lang] * 1.7) / 50) * 50, guess: true };
}

/** Credits for one spoken word, measured over our lessons: the voice also gets notes on how to say it, and they count. */
const WORD: Record<Lang, number> = { en: 2.7, hi: 2.25 };
/** What a voice for all lessons takes at most. Written lessons are counted exactly, recorded ones cost nothing more, all others are estimated. */
export async function docsVoice(store: Store, doc: string, style: Style, lang: Lang): Promise<DocsVoice> {
  if (await silent(store, { style, lang })) return { state: 'off' };
  if (own(style, lang)) return { state: 'free' };
  const [lessons, written, agreed, left] = await Promise.all([store.lessons(doc), store.written(doc), store.voice(doc), credits()]);
  const ready = new Set(written.filter((w) => w.style === style && w.lang === lang).map((w) => w.lesson));
  let sum = 0;
  for (const l of lessons) {
    const row = ready.has(l.id) ? await store.talk(l.id, lang, style) : undefined;
    const script = row && (await scriptOf(store, row));
    if (!script) sum += spoken(l.words) * WORD[lang];
    else if (!(await recorded(script))) sum += about(script);
  }
  // A tenth more is for questions, and because nobody knows the exact length of a lesson before it is written.
  sum *= 1.1;
  const round = sum < 5000 ? 100 : sum < 20000 ? 500 : 1000;
  const most = Math.ceil(sum / round) * round;
  return { state: agreed || !most ? 'on' : 'ask', lessons: lessons.length, most, agreed: agreed?.most ?? 0, used: agreed?.used ?? 0, ...(left === undefined ? {} : { left }) };
}
/** Somebody says yes to so many credits for the rest of the docs, but never to more than they can take. With 0 nothing new is recorded. */
export async function agree(store: Store, doc: string, style: Style, lang: Lang, most: number): Promise<DocsVoice> {
  const now = await docsVoice(store, doc, style, lang);
  if (now.state === 'off' || now.state === 'free') return now;
  await store.agreeVoice(doc, now.used + Math.max(0, Math.min(Math.floor(most), now.most)));
  return docsVoice(store, doc, style, lang);
}
/** The credits that are left this month. Only a key with the right to read the user knows that, and only we may see it. */
async function credits(): Promise<number | undefined> {
  if (!LOCAL) return undefined;
  if (Date.now() - (place.docsCredits?.at ?? 0) > 60_000) {
    const plan = await fetch('https://api.elevenlabs.io/v1/user/subscription', { headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY ?? '' }, cache: 'no-store', signal: AbortSignal.timeout(2500) })
      .then((r) => (r.ok ? (r.json() as Promise<{ character_count: number; character_limit: number }>) : undefined), () => undefined);
    place.docsCredits = { at: Date.now(), ...(plan ? { left: Math.max(0, plan.character_limit - plan.character_count) } : {}) };
  }
  return place.docsCredits?.left;
}

/** Records a lesson that has just been written, if its docs have a voice. */
export async function follow(store: Store, row: TalkRow): Promise<void> {
  if (row.state !== 'ready') return;
  const script = await scriptOf(store, row);
  const voice = await voiceOf(store, script);
  if (voice.state === 'none' && voice.may && !voice.note) await speak(store, script);
}
/** Records it, if what was agreed for the docs is enough. once: somebody has agreed to this one alone, so the docs do not pay for it. */
export function speak(store: Store, s: Script, once = false): Promise<unknown> {
  return start(`voice ${s.name}`, async () => {
    const planned = about(s);
    if (!s.doc || (!once && !(await store.takeVoice(s.doc, planned)))) return;
    let paid = 0;
    notes.set(s.name, '');
    await store.count(PAID, planned);
    try {
      const ours = !!own(s.style, s.lang, s.who);
      // Only our own voices know the sign for a space inside of a word.
      const read = (s.lang === 'hi' ? spelled(s.steps) : s.steps).map(aloud).map((t) => (ours ? t : t.replaceAll('·', '-')));
      const input = { style: s.style, lang: s.lang, ...(s.who ? { who: s.who } : {}), ...(s.slow ? { slow: true } : {}), steps: s.steps.map((shown, i) => ({ shown, read: read[i]! })) };
      if (FAR && ours) await store.count(SPOKEN);
      const got = FAR && ours ? { ...(await speakThere({ ...input, name: s.name })), paid: 0 } : await record(input);
      paid = got.paid;
      await mkdir(folder(), { recursive: true });
      await writeFile(join(folder(), `${s.name}.mp3`), got.mp3);
      // Written last: as long as it is not there, the recording is not finished.
      const last = join(folder(), `${s.name}.json`);
      await writeFile(`${last}.part`, JSON.stringify({ time: got.time, paid, read }));
      await rename(`${last}.part`, last);
    } catch (e) {
      if (!(e instanceof AiError)) console.error('[engine] voice', s.name, e);
      notes.set(s.name, e instanceof AiError ? e.message : /quota|credit|payment/i.test(String(e)) ? 'The voice account has no credits left.' : 'The recording did not work.');
    } finally {
      // What it really took. The plan is only close to it.
      if (!once) await store.takeVoice(s.doc, paid - planned);
      await store.count(PAID, paid - planned);
    }
  });
}
/** A recording, or only the part of it that the browser wants. want: the first and the last byte, as the browser says it. */
export async function recording(name: string, want?: [from: string, to: string]): Promise<{ data: Uint8Array<ArrayBuffer>; from: number; size: number } | undefined> {
  const file = /^[0-9a-f]{16}\.mp3$/.test(name) ? await open(join(folder(), name)).catch(() => undefined) : undefined;
  if (!file) return undefined;
  try {
    const { size } = await file.stat();
    const [a, b] = want ?? ['0', ''];
    const from = a ? Number(a) : Math.max(0, size - Number(b));
    const to = a && b ? Math.min(Number(b), size - 1) : size - 1;
    const data = new Uint8Array(Math.max(0, to - from + 1));
    if (data.length) await file.read(data, 0, data.length, from);
    return { data, from, size };
  } finally {
    await file.close();
  }
}
