// How long lessons are, and how fast they are spoken. The engine and the page count with the same numbers.
/** Spoken words for so many words of the docs. There has to be room to stay with a thought, but it is never a lecture. */
export const spoken = (source: number): number => Math.min(320, Math.max(130, source * 0.7));
/** Words a minute, with all the rests. In a lecture it is 200, but there every thought comes twice. */
export const WPM = 150;
/** How many minutes these lessons take together. */
export const minutes = (lessons: { words: number }[]): number => lessons.reduce((n, l) => n + spoken(l.words), 0) / WPM;
/** "2 h 10 min". Nobody knows it to the minute, so long times are rounded. */
export function inTime(min: number): string {
  const n = min < 10 ? Math.max(1, Math.round(min)) : Math.round(min / 5) * 5;
  return n < 60 ? `${n} min` : `${Math.floor(n / 60)} h${n % 60 ? ` ${n % 60} min` : ''}`;
}
/** What the person can choose: how fast the voice and the board go. For Slow our own voices speak every word slower themselves, in a recording of its own. Nothing is stretched. */
export const SLOW = 0.85;
export const SPEEDS = [{ name: 'Slow', rate: SLOW }, { name: 'Normal', rate: 1 }, { name: 'Fast', rate: 1.25 }] as const;
