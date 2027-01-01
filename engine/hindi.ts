// Hinglish is shown in Latin letters, but a voice reads Hindi only in Devanagari: "hai" it would read like an English word. This writes the Hindi words in their own letters and leaves the English ones alone. No AI, no waiting: a list of words that the two teachers really use (pipeline/hindi.mjs), and how likely Hindi and English follow each other in their lectures.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** hindi, inner, outer: how often a word was said: in Hindi, as an English word inside of Hindi, and in an English sentence. next: how often one of these three follows another. */
export interface Words { hindi: Record<string, number>; inner: Record<string, number>; outer: Record<string, number>; next: number[][] }

const VOWELS: Record<string, string> = { अ: 'a', आ: 'A', इ: 'i', ई: 'I', उ: 'u', ऊ: 'U', ए: 'e', ऐ: 'E', ओ: 'o', औ: 'O', ऑ: 'o', ऋ: 'ri', 'ा': 'A', 'ि': 'i', 'ी': 'I', 'ु': 'u', 'ू': 'U', 'े': 'e', 'ै': 'E', 'ो': 'o', 'ौ': 'O', 'ॉ': 'o', 'ृ': 'ri' };
const SOUNDS: Record<string, string> = { क: 'k', ख: 'K', ग: 'g', घ: 'G', ङ: 'n', च: 'c', छ: 'C', ज: 'j', झ: 'J', ञ: 'n', ट: 't', ठ: 'T', ड: 'd', ढ: 'D', ण: 'n', त: 't', थ: 'T', द: 'd', ध: 'D', न: 'n', प: 'p', फ: 'P', ब: 'b', भ: 'B', म: 'm', य: 'y', र: 'r', ल: 'l', व: 'v', श: 'S', ष: 'S', स: 's', ह: 'h', 'ज़': 'z', 'फ़': 'P', 'क़': 'k', 'ख़': 'K', 'ग़': 'g', 'ड़': 'R', 'ढ़': 'Q' };
const isVowel = (s: string | undefined): boolean => !!s && 'aAiIuUeEoO'.includes(s);
/** "accha" and "pakka" have a sound that is held: ":". */
const held = (s: string): string => s.replace(/kK|gG|cC|jJ|tT|dD|pP|bB/g, (x) => `${x[1]}:`).replace(/([^:])\1+/g, '$1:');
/** The sounds of a Hindi word, one letter each. N: only heard in the nose. */
export function soundsOf(word: string): string {
  const out: string[] = [];
  /** Consonants that end in the short a that nobody writes. */
  const quiet = new Set<number>();
  for (const [x] of word.normalize('NFD').matchAll(/\p{L}\u093c?|\p{M}/gu)) {
    if (x === '्') quiet.delete(out.length - 1), out.pop();
    else if ('ंँ'.includes(x)) out.push('N');
    else if (VOWELS[x]) {
      if (/\p{M}/u.test(x)) quiet.delete(out.length - 1), out.pop();
      out.push(...VOWELS[x]);
    } else if (SOUNDS[x]) {
      out.push(SOUNDS[x], 'a');
      quiet.add(out.length - 1);
    }
  }
  // It is silent at the end, and between two consonants with vowels around them: samajhna, not samajhana.
  if (quiet.has(out.length - 1) && out.length > 2) out.pop();
  for (let i = out.length - 3; i > 1; i--) if (quiet.has(i) && isVowel(out[i + 2]) && !isVowel(out[i + 1]) && out[i + 1] !== 'N' && isVowel(out[i - 2])) out.splice(i, 1);
  return held(out.join(''));
}
const WRITTEN: [RegExp, string][] = [[/ksh/g, 'kS'], [/x/g, 'ks'], [/c?chh/g, 'C'], [/cch/g, 'C:'], [/ch/g, 'c'], [/kh/g, 'K'], [/gh/g, 'G'], [/jh/g, 'J'], [/th/g, 'T'], [/dh/g, 'D'], [/ph|f/g, 'P'], [/bh/g, 'B'], [/sh/g, 'S'], [/rh/g, 'Q'], [/q/g, 'k'], [/aa+/g, 'A'], [/ee+|ii+/g, 'I'], [/oo+|uu+/g, 'U'], [/ai|ei/g, 'E'], [/au|ou|ow(?=[^aeiou])/g, 'O'], [/w/g, 'v']];
const written = new Map<string, string>();
/** The sounds of a word as people type it. */
const typed = (word: string): string => written.get(word) ?? (written.size > 5000 && written.clear(), written.set(word, held(WRITTEN.reduce((s, [a, b]) => s.replace(a, b), word))).get(word)!);

/** How different two sounds are. Of the pairs with an h, the one that is typed comes first: nobody writes an h that is not there. */
const NEAR: Record<string, number> = Object.fromEntries(Object.entries({
 cC: 0.05, jz: 0.1, sS: 0.35, dR: 0.05, rR: 0.15, DQ: 0.05, dQ: 0.3, QR: 0.2, rQ: 0.3, nN: 0, mN: 0.15, KP: 9,
  aA: 0.2, iI: 0.15, uU: 0.15, eE: 0.3, oO: 0.3, eI: 0.6, oU: 0.6, ae: 0.5, ao: 0.6, ui: 0.8, ie: 0.5, uo: 0.5, AE: 0.6,
}).flatMap(([all, c]) => all.split(' ').flatMap((p) => [[p, c], [`${p[1]}${p[0]}`, c]])));
for (const p of 'kK gG jJ tT dD pP bB'.split(' ')) (NEAR[p] = 0.45), (NEAR[`${p[1]}${p[0]}`] = 0.7);
const between = (a: string, b: string): number => (a === b ? 0 : NEAR[a + b] ?? (isVowel(a) && isVowel(b) ? 1 : 1.6));
/** What it costs that a sound is only in one of the two spellings. open: another vowel is beside it. */
const alone = (s: string, last: boolean, open: boolean): number => (s === 'a' ? (open ? 0.8 : 0.35) : s === ':' ? 0.15 : s === 'N' ? 0.25 : s === 'h' ? (last ? 0.05 : 0.35) : s === 'y' ? 0.2 : isVowel(s) ? 0.8 : 1.3);
/** How far a typed word is from a Hindi one. 0: written exactly like this. */
export function far(word: string, sounds: string): number {
  const a = typed(word);
  const b = sounds;
  const row: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(1e9));
  row[0]![0] = 0;
  for (let i = 0; i <= a.length; i++) for (let k = 0; k <= b.length; k++) {
    const now = row[i]![k]!;
    if (now > 3) continue;
    const put = (x: number, y: number, c: number): void => void (row[x]![y] = Math.min(row[x]![y]!, now + c));
    if (i < a.length) put(i + 1, k, a[i] === ':' ? 0.4 : a[i] === 'a' && !isVowel(a[i + 1]) && !isVowel(a[i - 1]) ? 0.7 : alone(a[i]!, i === a.length - 1, true));
    if (k < b.length) put(i, k + 1, alone(b[k]!, k === b.length - 1, isVowel(b[k + 1]) || isVowel(b[k - 1])));
    if (i < a.length && k < b.length) {
      const [x, y] = [a[i]!, b[k]!];
      const end = i === a.length - 1 && k === b.length - 1;
      // At the end nobody writes a long vowel. Before h an a is often written as e or o: pehla, bohot.
      put(i + 1, k + 1, end && ['aA', 'iI', 'uU'].includes(x + y) ? 0 : y === 'a' && 'eo'.includes(x) && b[k + 1] === 'h' ? 0.1 : between(x, y));
      // bhai, laiye: two vowels that look like one.
      if (x === 'E' && 'aA'.includes(y) && 'iI'.includes(b[k + 1] ?? '-')) put(i + 1, k + 2, 0.1);
    }
  }
  return row[a.length]![b.length]!;
}
/** Words that can be the same have the same key: the strong consonants. */
const keyOf = (sounds: string): string => sounds.replace(/[aAiIuUeEoOhyNnv:]/g, '').replace(/[KGJTDPBCSQR]/g, (s) => ({ K: 'k', G: 'g', J: 'j', T: 't', D: 'd', P: 'p', B: 'b', C: 'c', S: 's', Q: 'd', R: 'd' })[s]!).replace(/z/g, 'j').replace(/(.)\1+/g, '$1');

/** So little may differ, for each sound of the word. */
const ROOM = 0.2;
interface Book { byKey: Map<string, { word: string; sounds: string; n: number }[]>; words: Words; sum: [number, number, number]; next: number[][] }
/** Makes the list ready to be asked. */
export function bookOf(words: Words): Book {
  const byKey: Book['byKey'] = new Map();
  for (const [word, n] of Object.entries(words.hindi)) {
    const sounds = soundsOf(word);
    for (const key of new Set([keyOf(sounds), keyOf(sounds.replace(/[QR]/g, 'r'))])) (byKey.get(key) ?? byKey.set(key, []).get(key)!).push({ word, sounds, n });
  }
  const sum = [words.hindi, words.inner, words.outer].map((w) => Object.values(w).reduce((a, b) => a + b, 0)) as Book['sum'];
  return { byKey, words, sum, next: words.next.map((r, i) => r.map((n, k) => Math.log((n + 1) / r.reduce((a, b) => a + b, 3)) - (i !== k && (i === 2 || k === 2) ? 1 : 0))) };
}
let kept: Book | undefined;
const book = (): Book => (kept ??= bookOf(JSON.parse(readFileSync(join(process.cwd(), 'engine', 'hindi.json'), 'utf8')) as Words));

/** The Hindi word that is meant, if it can be one. */
export function meant(word: string, b: Book): { word: string; n: number; far: number } | undefined {
  // Nobody writes a Hindi word with a c alone, or with an x.
  if (word.length < 2 || /c(?!c?h)|x/.test(word)) return undefined;
  let best: { word: string; n: number; far: number; fits: number } | undefined;
  for (const h of b.byKey.get(keyOf(typed(word))) ?? []) {
    const d = far(word, h.sounds);
    if (d > (OFTEN.has(h.word) ? 0.1 : 0.15 + ROOM * Math.min(typed(word).length, h.sounds.length))) continue;
    const fits = 0.6 * Math.log(h.n + 1) - 5 * d;
    if (!best || fits > best.fits) best = { word: h.word, n: h.n, far: d, fits };
  }
  return best;
}
/** People write these in many ways, or like another word. */
export const ALWAYS: Record<string, string> = { hai: 'है', chai: 'चाय', hain: 'हैं', to: 'तो', toh: 'तो', mein: 'में', me: 'में', mai: 'मैं', nahi: 'नहीं', nahin: 'नहीं', kyun: 'क्यों', kyu: 'क्यों', kyon: 'क्यों', wo: 'वो', woh: 'वो', voh: 'वो', ye: 'ये', yeh: 'ये', pe: 'पे', na: 'ना', ji: 'जी', is: 'इस', us: 'उस', the: 'थे', ho: 'हो', do: 'दो', ya: 'या', hi: 'ही', bhi: 'भी', bhai: 'भाई', hum: 'हम', ham: 'हम', isse: 'इससे', usse: 'उससे', jisse: 'जिससे', kisse: 'किससे', in: 'इन', un: 'उन', par: 'पर', ab: 'अब', sab: 'सब', aur: 'और', ek: 'एक', kya: 'क्या', ke: 'के', ka: 'का', ko: 'को', se: 'से', ne: 'ने', jo: 'जो', mann: 'मन', tum: 'तुम', bhaiya: 'भैया' };
const OFTEN = new Set(Object.values(ALWAYS));
/** Written like an English word that docs are full of. Its neighbours say which one is meant: before and after are the Hindi words there, if they are any. */
const EITHER: Record<string, { word: string; hindi: (before?: string, after?: string) => boolean }> = {
  log: { word: 'लोग', hindi: (a, b) => (a === '' ? !!b && !/^कर/.test(b) : /^(हम|आप|तुम|सब|वो|ये|कुछ|बहुत|कई|सारे|काफ़ी|काफी|वाले|ऐसे|ज़्यादातर|जो|उन|इन|जिन|बाकी|दूसरे|इतने|कितने|दो|तीन|चार|पाँच|दस|सौ|हज़ार|लाख)$/.test(a ?? '')) },
  tab: { word: 'तब', hindi: (a, b) => !/^(में|को|पर|पे|का|के|की|से|खोल.*|बंद|बदल.*)$/.test(b ?? '') && !/^(एक|नया|नये|नए|दूसरे|दूसरा|हर|इस|उस|इसी|उसी|अगले)$/.test(a ?? '') },
  main: { word: 'मैं', hindi: (a, b) => !!b && !/^(का|की|के|एक|दो|इसका|उसका|आपका)$/.test(a ?? '') },
};
/** "ki" is two words: "that" after a verb or before a new sentence, else "of". */
const ki = (before: string, after = ''): string => /([^क]ो|ओ|है|हैं|था|थे|थी|हूँ|ता|ते|ती|मान|मतलब|पता|यही|इतन[ाेी]|क्यों|कहा|बोला|बताया|सोचा|लगा|याद|ये)$/.test(before) || /^(आप|हम|मैं|तुम|वो|ये|अगर|जब|क्या|कौन|कैसे|कब|कहाँ|आपको|आपने|हमने|कोई|इसमें)$/.test(after) ? 'कि' : 'की';

/** Writes the Hindi words of Hinglish sentences in Devanagari, word for word. */
export function spelled(steps: string[], b = book()): string[] {
  return steps.map((step) => {
    const words = step.split(/\s+/).filter(Boolean).map((w) => {
      const [, before = '', word = '', after = ''] = /^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/u.exec(w)!;
      return { before, word, after, low: word.toLowerCase() };
    });
    const first = (i: number): boolean => !i || /[.?!।]/.test(words[i - 1]!.after);
    // What each word would be in Hindi. A name, an abbreviation or code never is.
    const can = words.map(({ word, low }, i) => {
      if (!/^\p{L}+$/u.test(word) || (word.length > 1 && word === word.toUpperCase()) || (!first(i) && word !== low)) return undefined;
      if (low === 'is' && /^(that|this|it|there|what|which|here|where|who|he|she)$/.test(words[i - 1]?.low ?? '')) return undefined;
      const known = Object.hasOwn(ALWAYS, low) ? ALWAYS[low]! : Object.hasOwn(EITHER, low) ? EITHER[low]!.word : undefined;
      return known ? { word: known, n: Math.max(20, b.words.hindi[known] ?? 0), far: 0 } : meant(low, b);
    });
    words.forEach(({ low }, i) => {
      if (Object.hasOwn(EITHER, low) && !EITHER[low]!.hindi(first(i) ? '' : can[i - 1]?.word, can[i + 1]?.word)) can[i] = undefined;
    });
    // The most likely way through the whole step: every word is Hindi (H), English inside of Hindi (I), or part of an English sentence (O).
    const count = (w: Record<string, number>, low: string): number => (Object.hasOwn(w, low) ? w[low]! : 0) + 0.02;
    let ways = ['H', 'I', 'O'].map((path) => ({ sum: path === 'O' ? -1 : 0, path }));
    words.forEach(({ low }, i) => {
      const h = can[i];
      const likely = [h ? Math.log((h.n + 1) / b.sum[0]) - 5 * h.far : -30, Math.log(count(b.words.inner, low) / b.sum[1]), Math.log(count(b.words.outer, low) / b.sum[2])];
      ways = likely.map((l, k) => {
        // A new sentence can be in the other language.
        const from = ways.map((w, j) => w.sum + (i ? b.next[j]![k]! * (first(i) ? 0.5 : 1) : 0));
        const best = from.indexOf(Math.max(...from));
        return { sum: from[best]! + l, path: ways[best]!.path.slice(0, i) + 'HIO'[k]! };
      });
    });
    const { path } = ways.reduce((x, y) => (y.sum > x.sum ? y : x));
    // An English sentence keeps its full stop.
    let own = false;
    return words.map(({ before, word, after, low }, i) => {
      own = path[i] === 'H' || (own && !first(i));
      const hindi = path[i] !== 'H' ? word : low === 'ki' ? ki(/[,:;]/.test(words[i - 1]?.after ?? '') ? 'है' : can[i - 1]?.word ?? '', can[i + 1]?.word) : can[i]?.word ?? word;
      return `${before}${hindi}${own ? after.replace(/\.$/, '।') : after}`;
    }).join(' ');
  });
}
