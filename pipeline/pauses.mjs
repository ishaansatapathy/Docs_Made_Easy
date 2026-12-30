// Where a teacher would stop while talking, and for how long. A small model learned it from the lectures, see teaching/README.md.
// Its weights are in teaching/rhythm.json. This is the same calculation as in the training: the words around a place, the marks, and how long it is since the last pause.
import { readFileSync } from 'node:fs';

const M = JSON.parse(readFileSync(new URL('../teaching/rhythm.json', import.meta.url), 'utf8'));
const MARK = { '.': 's', '।': 's', '!': 's', '?': 'q', ',': 'c', ':': 'c', ';': 'c', '…': 'c', '-': 'c' };
/** The bare word: small letters, no marks, and one spelling where Hindi has two. */
export const bare = (w) => w.normalize('NFD').replace(/[^\p{L}\p{N}_\u0900-\u0963\u0966-\u097f']/gu, '').replaceAll('\u093c', '').replaceAll('\u0901', '\u0902').toLowerCase();
export const markOf = (w) => MARK[w.at(-1)] ?? 'n';
const bucket = (n) => (n < 5 ? n : n < 7 ? 5 : n < 9 ? 7 : n < 12 ? 9 : 12);
const script = (w) => (/^[\x00-\x7f]*$/.test(w) ? 'L' : 'D');

function features(w, e, i, who, since, left, back) {
  const [a, b, z, c] = [w[i], w[i + 1], i ? w[i - 1] : '^', w[i + 2] ?? '$'];
  const n = bucket(since);
  const f = [`e:${e[i]}`, `a:${a}`, `b:${b}`, `ab:${a} ${b}`, `za:${z} ${a}`, `e${e[i]}b:${b}`, `n:${n}`, `l:${Math.min(left, 6)}`, `s:${script(a)}${script(b)}`, `k:${Math.min(back, 3)}`, `la:${Math.min(a.length, 9)}`, `lb:${Math.min(b.length, 9)}`,
    `e${e[i]}n:${n}`, `bc:${b} ${c}`, `zab:${z} ${a} ${b}`, `kn:${Math.min(back, 6)} ${n}`, `e${e[i]}l:${Math.min(left, 6)}`];
  return [...f, ...f.filter((x) => ['e:', 'a:', 'b:', 'n:', 'k:'].includes(x.slice(0, 2))).map((x) => `${who}|${x}`), who];
}
/** The longest pause in seconds inside a sentence, at a comma, after a question and after a sentence. */
const MOST = { n: 0.6, c: 0.75, q: 0.9, s: 0.95 };
/** One pause in so many words, as in the lectures. A lesson has more marks than free speech, so without this it would stop too often. */
const RUN = 10;
/** In a lecture people also search for words. In a lesson the pauses are a little shorter. */
const SHORTER = 0.85;

/** Seconds of pause after every word, 0 for none. who: enh, hih or hip, the language and the teacher. steps: how many pauses between thoughts come on top. */
export function pausesFor(words, who, steps = 0) {
  const w = words.map(bare);
  const e = words.map(markOf);
  const group = `${who.slice(0, 2)} ${who.slice(2)}`;
  const [limit, spread] = [M.limit[group] ?? M.limit['hi p'], M.spread[group] ?? M.spread['hi p']];
  const left = [];
  for (let i = e.length - 1, run = 9; i >= 0; i--) left[i] = run = e[i] === 'n' ? run + 1 : 0;
  const go = (more) => {
    let [since, back, turn] = [0, 0, 0];
    return words.map((_, i) => {
      if (i === words.length - 1) return 0;
      since++;
      back++;
      let [z, long] = [M.pause, M.length];
      for (const f of features(w, e, i, who, since, left[i], back)) {
        const [p, l] = M.weights[f] ?? [0, 0];
        z += p;
        long += l;
      }
      // Looking for a word twice in a row is real, but nobody wants it in a lesson. After the first word of a sentence it is fine: "So | now ...".
      const stumbles = e[i] === 'n' && since < 3 && back > 1;
      if ('sq'.includes(e[i])) back = 0;
      if (z <= limit[e[i]] + more || stumbles) return 0;
      since = 0;
      // No two pauses of a person are equally long: the same spread as in the lectures, in a fixed order.
      return Math.min(MOST[e[i]], Math.max(0.2, Math.exp(long + spread[(turn++ * 7 + 3) % spread.length]) * SHORTER));
    });
  };
  for (let more = 0; ; more += 0.1) {
    const out = go(more);
    if (more > 4 || out.filter(Boolean).length + steps <= words.length / RUN) return out;
  }
}
