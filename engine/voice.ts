// The recorded voice of a lesson. It costs credits of our account, so nothing is recorded by itself: somebody sees the price and asks for it, and every day has a limit.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Lang, Style, Timing } from '../lib/class/types';
import { cost, record } from '../pipeline/record.mjs';
import { AiError, type Ai } from './ai';
import { LOCAL } from './http';
import { running, start } from './jobs';
import { hash, type TalkRow } from './store';
import { bare, wordsOf } from './talk';
import type { Written } from './write';

export type Voice =
  /** There is no voice on this server, or it has spoken enough for today. */
  | { state: 'off' }
  /** Not recorded yet. credits: about what it would cost. note: why the last try did not work. */
  | { state: 'none'; credits: number; note?: string }
  | { state: 'recording' }
  | { state: 'ready'; audio: string; time: Timing[] };

const folder = (): string => join(process.env.ENGINE_DATA || join(process.cwd(), 'data'), 'voice');
/** Credits that may be used in a day. While we build, whoever clicks is the one who pays. */
const LIMIT = LOCAL ? Infinity : Number(process.env.VOICE_PER_DAY || 0);
const place = globalThis as { docsVoice?: { day: string; paid: number; notes: Map<string, string> } };
const today = (): NonNullable<typeof place.docsVoice> => {
  const day = new Date().toISOString().slice(0, 10);
  return place.docsVoice?.day === day ? place.docsVoice : (place.docsVoice = { day, paid: 0, notes: new Map() });
};

interface Script { style: Style; lang: Lang; steps: string[]; /** The same words in the same voice have the same name. */ name: string }
export const scriptOf = (row: TalkRow): Script => {
  const [style, lang, steps] = [row.style as Style, row.lang as Lang, (row.talk as Written).talk.steps.map((s) => s.say)];
  return { style, lang, steps, name: hash(JSON.stringify([style, lang, steps])) };
};
const about = ({ style, lang, steps }: Script): number => cost({ style, lang, steps: steps.map((s) => ({ shown: s, read: s })) });

export async function voiceOf(s: Script): Promise<Voice> {
  try {
    const { time } = JSON.parse(await readFile(join(folder(), `${s.name}.json`), 'utf8')) as { time: Timing[] };
    return { state: 'ready', audio: `/api/voice/${s.name}.mp3`, time };
  } catch {
    // Not recorded yet.
  }
  if (running(`voice ${s.name}`)) return { state: 'recording' };
  const credits = about(s);
  const { paid, notes } = today();
  if (!process.env.ELEVENLABS_API_KEY || paid + credits > LIMIT) return { state: 'off' };
  const note = notes.get(s.name);
  return { state: 'none', credits, ...(note ? { note } : {}) };
}
/** Records it. Give it an AI for Hinglish: the voice reads Hindi words better in their own letters. */
export function speak(s: Script, ai: () => Ai): Promise<unknown> {
  return start(`voice ${s.name}`, async () => {
    const day = today();
    day.notes.delete(s.name);
    try {
      const read = s.lang === 'hi' ? await devanagari(ai(), s.steps) : s.steps;
      const { mp3, time, paid } = await record({ style: s.style, lang: s.lang, steps: s.steps.map((shown, i) => ({ shown, read: read[i]! })) });
      day.paid += paid;
      await mkdir(folder(), { recursive: true });
      await writeFile(join(folder(), `${s.name}.mp3`), mp3);
      // Written last: as long as it is not there, the recording is not finished.
      await writeFile(join(folder(), `${s.name}.json`), JSON.stringify({ time, paid, read }));
    } catch (e) {
      if (!(e instanceof AiError)) console.error('[engine] voice', s.name, e);
      day.notes.set(s.name, e instanceof AiError ? e.message : 'The recording did not work.');
    }
  });
}
export const recording = (name: string): Promise<Buffer | undefined> => (/^[0-9a-f]{16}\.mp3$/.test(name) ? readFile(join(folder(), name)).catch(() => undefined) : Promise.resolve(undefined));

/** Hinglish word for word in the letters that a voice needs: "Accha ek exam lete hain." becomes "अच्छा एक exam लेते हैं।" */
async function devanagari(ai: Ai, steps: string[]): Promise<string[]> {
  const { text } = await ai.ask({
    system: `You get Hinglish sentences that a voice will read. Write every Hindi word in Devanagari, correctly spelled. Leave every English word and every name exactly as it is, in Latin letters. Change, add, join and leave out nothing: the same words in the same order, the same number of words. Example: "Accha ek exam ka example lete hain. Ye jo student hai na, isne almost poora internet padh rakha hai." becomes "अच्छा एक exam का example लेते हैं। ये जो student है ना, इसने almost पूरा internet पढ़ रखा है।" Answer with JSON: {"steps": [...]}, one text for each text you got.`,
    turns: [{ who: 'person', text: JSON.stringify({ steps }) }],
    shape: { type: 'object', additionalProperties: false, required: ['steps'], properties: { steps: { type: 'array', items: { type: 'string' } } } },
  });
  let got: unknown;
  try {
    got = (JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)) as { steps?: unknown }).steps;
  } catch {
    // Then nothing of it can be used.
  }
  const list = Array.isArray(got) ? got.map(String) : [];
  if (!/\p{Script=Devanagari}/u.test(list.join(' '))) throw new AiError('The AI could not prepare the Hindi words for the voice. Try again.', 'broken');
  return steps.map((s, i) => align(wordsOf(s), wordsOf(list[i] ?? '')).join(' '));
}
/** Puts the Hindi spelling on the words it belongs to. The English words are the same in both, so they hold it in place. Where the numbers of words differ, the words stay as they were. */
export function align(shown: string[], read: string[]): string[] {
  const same = (i: number, k: number): boolean => bare(shown[i]!) === bare(read[k]!);
  // The longest row of words that are the same in both.
  const long = Array.from({ length: shown.length + 1 }, () => new Array<number>(read.length + 1).fill(0));
  for (let i = shown.length - 1; i >= 0; i--) for (let k = read.length - 1; k >= 0; k--) long[i]![k] = same(i, k) ? long[i + 1]![k + 1]! + 1 : Math.max(long[i + 1]![k]!, long[i]![k + 1]!);
  const out: string[] = [];
  let [i, k] = [0, 0];
  while (i < shown.length) {
    let [a, b] = [i, k];
    while (a < shown.length && b < read.length && !same(a, b)) if (long[a + 1]![b]! >= long[a]![b + 1]!) a++; else b++;
    if (a >= shown.length || b >= read.length) [a, b] = [shown.length, read.length];
    for (let n = i; n < a; n++) out.push(a - i === b - k ? dressed(shown[n]!, read[k + n - i]!) : shown[n]!);
    if (a < shown.length) out.push(shown[a]!);
    [i, k] = [a + 1, b + 1];
  }
  return out.map((w) => w.replace(/\.$/, '।'));
}
/** The letters of the one, the marks of the other. A word that is not Hindi letters stays as it was. */
const dressed = (shown: string, read: string): string => (/\p{Script=Devanagari}/u.test(read) ? `${read.replace(/[^\p{L}\p{M}\p{N}]+$/u, '')}${/[^\p{L}\p{M}\p{N}]*$/u.exec(shown)![0]}` : shown);
