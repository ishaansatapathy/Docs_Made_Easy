// When every word is said, as long as nobody has recorded the lesson yet: the pace and the pauses of the teacher, measured in the lectures.
import { bare, pausesFor } from '../pipeline/pauses.mjs';
import { read, type Lang, type Lesson, type Timing } from '../lib/class/types';

/** Words a minute without the pauses. */
const PACE: Record<Lang, number> = { en: 205, hi: 215 };
const WHO = { story: { en: 'enh', hi: 'hih' }, problem: { en: 'enp', hi: 'hip' } } as const;
/** The rest between two steps, in seconds. */
const REST = 0.55;

export function draft(lesson: Lesson, lang: Lang): Timing[] {
  const texts = lesson.steps.map((s) => read(lang === 'en' ? s.say.en : s.say.hi[0]).words);
  const all = texts.flat();
  const pauses = pausesFor(all, WHO[lesson.style][lang], texts.length);
  // A long word takes longer than a short one.
  const weights = all.map((w) => 1.6 + bare(w).length);
  const second = (all.length * 60) / PACE[lang] / weights.reduce((a, b) => a + b, 0);
  let [now, i] = [0.35, 0];
  return texts.map((words) => {
    const start = now;
    const at = words.map(() => {
      const from = now;
      now += weights[i]! * second + (pauses[i] ?? 0);
      i++;
      return Math.round(from * 100) / 100;
    });
    const end = now;
    now += REST;
    return { start: Math.round(start * 100) / 100, end: Math.round(end * 100) / 100, words: at };
  });
}
