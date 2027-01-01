// The same lesson in the other language. Its board is finished and stays as it is, only the words change. So the AI has little to write, and whoever changes the language sees the same picture.
// Every word on which something appears carries a number, {1}, {2}. The AI puts the same numbers into its own sentences.
import { z } from 'zod';
import type { Problem } from './check';
import { list, maybe, of, settled, speakable, bare, text, wordsOf, type Talk, type TalkStep } from './talk';

/** The words of a step on which something appears, from the second word on. What is there from the beginning needs no mark. */
const spots = (s: TalkStep): number[] => [...new Set(s.draw.map((d) => d.at ?? 0))].filter((at) => at > 0).sort((a, b) => a - b);
export function marked(s: TalkStep): string {
  const at = spots(s);
  return wordsOf(s.say).map((w, i) => (at.includes(i) ? `{${at.indexOf(i) + 1}}${w}` : w)).join(' ');
}
/** What stands on the board, so that the voice calls things by the same names. */
export const written = (s: TalkStep): string[] => [...new Set(s.draw.flatMap((d) => (d.text && d.do !== 'code' && d.do !== 'point' ? [d.text] : [])))];

const Said = z.preprocess((v) => (typeof v === 'string' ? { say: v } : v), z.object({ nr: z.coerce.number().optional(), say: z.string().min(1) }));
const Told = z.object({ steps: z.array(Said).min(1), question: maybe(z.object({ ask: z.string().min(1), answer: z.string().min(1) })).catch(undefined) });
export const ASKED = of({ ask: text, answer: text });
export const TOLD = of({ steps: list(of({ nr: { type: 'number' }, say: text })), question: ASKED });
/** One step alone. */
export const SAID = of({ say: text });

/** The new sentences of a step, and where its marks are in them. */
function heard(say: string, was: TalkStep): { say: string; at: Map<number, number>; lost: number[] } {
  const words: string[] = [];
  const there = new Map<number, number>();
  for (const raw of speakable(say.replace(/\{\s*(\d+)\s*\}\s*/g, ' {$1}')).split(/\s+/)) {
    const word = raw.replace(/\{(\d+)\}/g, (_, n: string) => {
      if (!there.has(Number(n))) there.set(Number(n), words.length);
      return '';
    });
    // A mark can stand between a word and its comma.
    if (!word) continue;
    if (/[\p{L}\p{N}]/u.test(word) || !words.length) words.push(word);
    else words.push(words.pop()! + word);
  }
  const old = wordsOf(was.say);
  const at = new Map<number, number>([[0, 0]]);
  const lost: number[] = [];
  const from = spots(was);
  from.forEach((spot, i) => {
    const place = there.get(i + 1);
    if (place !== undefined) at.set(spot, Math.min(place, words.length - 1));
  });
  from.forEach((spot, i) => {
    if (at.has(spot)) return;
    // A forgotten mark: most technical words are the same in both languages.
    const same = words.findIndex((w) => bare(w) === bare(old[spot]!));
    if (same >= 0 && bare(old[spot]!).length > 2) return void at.set(spot, same);
    lost.push(i + 1);
    // Else it comes about as late as before, between its neighbours.
    const known = [...at.keys()].sort((a, b) => a - b);
    const [a, b] = [known.findLast((k) => k < spot) ?? 0, known.find((k) => k > spot) ?? old.length];
    const [x, y] = [at.get(a) ?? 0, at.get(b) ?? words.length];
    at.set(spot, Math.max(0, Math.min(words.length - 1, Math.round(x + ((y - x) * (spot - a)) / (b - a)))));
  });
  return { say: words.join(' '), at, lost };
}

/** A step that is so much shorter than before has lost something. Hinglish and English need about as many words for the same. */
const SHORT = 0.6;

/** Puts the new words onto the old board. Nothing comes back if there are not as many steps as before. lost: what the AI has forgotten, marks or whole sentences, as words for it. */
export function retold(was: Talk, given: unknown): { talk: Talk; lost: Problem[] } | undefined {
  const got = Told.safeParse(given);
  if (!got.success || got.data.steps.length !== was.steps.length) return undefined;
  const { steps: all, question } = got.data;
  const steps = all.every((s, i) => all.some((x) => x.nr === i + 1)) ? [...all].sort((a, b) => a.nr! - b.nr!) : all;
  const lost: Problem[] = [];
  const talk: Talk = {
    ...was,
    steps: was.steps.map((s, i) => {
      const now = heard(steps[i]!.say, s);
      if (now.lost.length) lost.push({ step: i + 1, what: `${now.lost.map((n) => `{${n}}`).join(', ')} ${now.lost.length === 1 ? 'is' : 'are'} missing. Put every mark before the word that names the same thing.` });
      const [before, after] = [wordsOf(s.say).length, wordsOf(now.say).length];
      if (after < before * SHORT) lost.push({ step: i + 1, what: `Only ${after} words, before there were ${before}. Say every sentence: "${s.say}"` });
      return { ...s, say: now.say, draw: settled(s.draw.map((op) => ({ ...op, at: now.at.get(op.at ?? 0) ?? 0 }))), wrong: [] };
    }),
    ...(was.question ? { question: question ?? was.question } : {}),
  };
  return { talk, lost };
}
