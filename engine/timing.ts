// When every word is said, as long as nobody has recorded the lesson yet: the pace and the pauses of the teacher, measured in the lectures.
import { bare, markOf, pausesFor } from '../pipeline/pauses.mjs';
import { read, type Lang, type Lesson, type Style, type Timing } from '../lib/class/types';

/** Words a minute without the pauses. A little slower than in the lectures: there every thought comes twice, here once. */
const PACE: Record<Lang, number> = { en: 186, hi: 192 };
const WHO = { story: { en: 'enh', hi: 'hih' }, problem: { en: 'enp', hi: 'hip' }, soft: { en: 'enh', hi: 'hih' } } as const;
/** The rest between two steps, in seconds. */
const REST = 1.1;
/** The least pause after a sentence, a question and a comma, as in the recordings. */
const LEAST: Record<string, number> = { s: 0.68, q: 0.85, c: 0.26 };
/** The soft voice takes its time: so much longer is every word and every rest. */
const CALM: Record<Style, number> = { story: 1, problem: 1, soft: 1.12 };

export function draft(lesson: Lesson, lang: Lang): Timing[] {
  const texts = lesson.steps.map((s) => read(lang === 'en' ? s.say.en : s.say.hi[0]).words);
  const all = texts.flat();
  const calm = CALM[lesson.style];
  const pauses = pausesFor(all, WHO[lesson.style][lang], texts.length);
  // A long word takes longer than a short one.
  const weights = all.map((w) => 1.6 + bare(w).length);
  const second = (all.length * 60 * calm) / PACE[lang] / weights.reduce((a, b) => a + b, 0);
  let [now, i] = [0.35, 0];
  return texts.map((words) => {
    const start = now;
    const at = words.map((w, k) => {
      const from = now;
      now += weights[i]! * second + Math.max(pauses[i] ?? 0, k < words.length - 1 ? (LEAST[markOf(w)] ?? 0) : 0) * calm;
      i++;
      return Math.round(from * 100) / 100;
    });
    const end = now;
    now += REST * calm;
    return { start: Math.round(start * 100) / 100, end: Math.round(end * 100) / 100, words: at };
  });
}
