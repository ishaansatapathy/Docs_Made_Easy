// How wide words are on the board, measured in the browser with the fonts of the board at size 100.
const CHARS = `${Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('')}’‘“”–—…→←×✓✗₹€°·•é`;
const table = (list: number[]): Map<string, number> => new Map([...CHARS].map((c, i) => [c, list[i]!]));
const HAND = table([40, 31, 37, 78, 72, 93, 72, 22, 44, 40, 53, 55, 26, 41, 27, 56, 66, 43, 70, 61, 59, 62, 64, 56, 64, 63, 26, 30, 55, 55, 55, 47, 83, 68, 76, 63, 78, 71, 66, 78, 57, 55, 57, 58, 54, 77, 63, 77, 70, 77, 74, 62, 76, 73, 54, 74, 60, 52, 83, 47, 59, 50, 51, 67, 60, 58, 56, 50, 61, 54, 50, 56, 57, 24, 33, 53, 23, 66, 53, 60, 54, 54, 41, 54, 55, 55, 53, 69, 59, 53, 57, 50, 30, 54, 67, 30, 27, 41, 43, 70, 94, 71, 70, 70, 55, 90, 82, 70, 71, 41, 20, 52, 55]);
const CLEAN = table([25, 24, 34, 69, 55, 73, 68, 17, 24, 24, 36, 55, 23, 32, 23, 41, 55, 55, 55, 55, 55, 55, 55, 55, 55, 55, 23, 23, 55, 55, 55, 46, 86, 65, 60, 70, 67, 57, 52, 72, 68, 25, 54, 64, 49, 84, 67, 74, 55, 77, 60, 56, 49, 65, 60, 92, 65, 53, 58, 27, 43, 27, 58, 44, 29, 53, 57, 51, 57, 53, 33, 51, 55, 23, 23, 54, 26, 83, 55, 57, 57, 57, 41, 46, 35, 55, 50, 73, 52, 50, 46, 25, 26, 25, 55, 26, 26, 44, 44, 41, 105, 67, 112, 112, 55, 74, 81, 55, 55, 41, 31, 36, 53]);
export type Face = 'hand' | 'clean' | 'code';
/** The room between two lines, and above the first one, as parts of the size of the letters. */
export const LINE = 1.22;
export const UP = 0.89;
/** The width of one line. */
export function wide(text: string, size: number, face: Face): number {
  if (face === 'code') return [...text].length * size * 0.55;
  const t = face === 'hand' ? HAND : CLEAN;
  return ([...text].reduce((n, c) => n + (t.get(c) ?? 62), 0) * size) / 100;
}
/** Breaks a label into lines of about the same length. */
export function wrap(text: string, most: number, size: number, face: Face, rows = 3): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  for (let n = 1; n <= rows; n++) {
    const goal = Math.max(most * (n === rows ? 1.5 : 1), 0);
    const best = split(words, n, size, face);
    if (best && best.every((l) => wide(l, size, face) <= goal)) return best;
  }
  return split(words, Math.min(rows, words.length), size, face) ?? [text];
}
function split(words: string[], n: number, size: number, face: Face): string[] | undefined {
  if (n > words.length) return undefined;
  if (n === 1) return [words.join(' ')];
  let best: string[] | undefined;
  let least = Infinity;
  for (let i = 1; i <= words.length - n + 1; i++) {
    const rest = split(words.slice(i), n - 1, size, face);
    if (!rest) continue;
    const all = [words.slice(0, i).join(' '), ...rest];
    const longest = Math.max(...all.map((l) => wide(l, size, face)));
    if (longest < least) [best, least] = [all, longest];
  }
  return best;
}
