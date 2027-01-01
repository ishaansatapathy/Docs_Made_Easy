// Reads what the writer wrote like a strict editor. Plain rules, no AI: is everything from the docs in it, is nothing in it that the docs do not say, can it be spoken and drawn?
import type { Lang, Style } from '../lib/class/types';
import { short } from './aloud';
import { length, linesOf, type Lexicon, type Piece, type Place } from './prompt';
import { bare, wordsOf, type Op, type Talk, type TalkStep } from './talk';
import { plain, weight } from './types';

/** hard: a lesson with this is wrong. The others only make it worse. step: from 1. */
export interface Problem { step?: number; what: string; hard?: true }
export interface Proof { problems: Problem[]; /** Which piece is taught in which steps, and what was left out. */ taught: Record<string, number[]>; skipped: { block: string; why: string }[] }

const SMALL = new Set(('the and for that this with from you your are was were can will not but have has had its it a an of to in on is as by or be if at we our they their them then than when what which who how why where there here into out over under about more most very just only also each other some any all one two like use uses used using may might should would could does did do so such get gets make makes made set sets see want need new same own these those both between after before because while been being he she his her i me my yes no ok let lets now first next last many much few lot thing things way ways example examples note called call calls work works working code file files name names value values following example').split(' '));
/** One form for "handler" and "handlers", "routing" and "route". */
const stem = (w: string): string => (w.length > 4 ? w.replace(/(ies)$/, 'y').replace(/(ing|ed|es|er|ers|s|e)$/, '') : w);
const tokens = (t: string): string[] => t.split(/[^\p{L}\p{N}+#]+/u).filter(Boolean);
/** The words of a text that mean something, each in one form. */
export const terms = (t: string): string[] => [...new Set(tokens(t).map((w) => w.toLowerCase()).filter((w) => w.length > 2 && !SMALL.has(w) && !/^\d+$/.test(w)).map(stem))];

const UNITS: Record<string, number> = Object.fromEntries('zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ').map((w, i) => [w, i]));
Object.assign(UNITS, { ek: 1, teen: 3, chaar: 4, char: 4, paanch: 5, panch: 5, saat: 7, aath: 8, dus: 10, das: 10, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, gyarah: 11, barah: 12, pandrah: 15, bees: 20, pachaas: 50, pachas: 50 });
const SCALE: Record<string, number> = { hundred: 100, sau: 100, thousand: 1000, hazaar: 1000, hazar: 1000, lakh: 1e5, million: 1e6, crore: 1e7, billion: 1e9 };
/** All numbers in a text, written as digits or as words. */
export function numbers(text: string): number[] {
  const out: number[] = [];
  let now: number | undefined;
  let whole = 0;
  const end = (): void => {
    if (now !== undefined || whole) out.push(whole + (now ?? 0));
    [now, whole] = [undefined, 0];
  };
  for (const raw of text.toLowerCase().replace(/(\d),(?=\d{3})/g, '$1').replace(/\bdo (?=(sau|hazaa?r|lakh|crore)\b)/g, 'two ').split(/[\s-]+/)) {
    const w = raw.replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, '');
    const digits = /^\d+(\.\d+)?/.exec(w);
    if (digits) {
      if (now !== undefined) end();
      now = Number(digits[0]);
      if (/^\d+(\.\d+)?$/.test(w)) continue;
      end();
      // "v18.2" and "3x4" have more than one.
      out.push(...(w.slice(digits[0].length).match(/\d+(\.\d+)?/g) ?? []).map(Number));
    } else if (w in UNITS) {
      if (now !== undefined && !(now % 100 === 0 || (now % 10 === 0 && now >= 20 && UNITS[w]! < 10))) end();
      now = (now ?? 0) + UNITS[w]!;
    } else if (w in SCALE) {
      if (SCALE[w]! >= 1000) [whole, now] = [whole + (now ?? 1) * SCALE[w]!, undefined];
      else now = (now ?? 1) * SCALE[w]!;
    } else {
      end();
      out.push(...(w.match(/\d+/g) ?? []).map(Number));
    }
  }
  end();
  return out;
}

/** Words that a machine likes and a teacher never says. */
const SLOP = /\b(delve|crucial|seamless(ly)?|robust|powerful|unlock|unleash|leverage|harness|game[- ]?changer|in conclusion|in summary|to sum up|let's dive|dive (in|into|deep)|in this (lesson|video|chapter)|welcome (back|to)|hello (everyone|guys)|hey (guys|everyone)|namaste|buckle up|imagine a world|it's worth noting|elevate|journey|realm|tapestry|not just \w+, (but|it's)|is lesson mein|iss lesson)\b/i;
const HINDI = new Set('hai hain ka ki ke ko se mein me par pe ye yeh wo woh aur bhi hi toh to nahi nahin kya kyun kaise ab abhi aap hum isko usko iska uska isse usse jo jab tab phir agar karna karo karte karta karti kar diya deta dete lo do raha rahe rahi ho hota hoti tha thi the gaya gayi gaye jaata jayega sab kuch ek apna apni apne yahan wahan matlab bas bilkul'.split(' '));
/** Hindi words that are no English words. */
const ONLY_HINDI = new Set([...HINDI].filter((w) => !'to me the do tab par bas pe hi se lo jo ho hum'.split(' ').includes(w)).concat('naya nayi naye purana purani purane andar bahar kaam pehle baad'.split(' ')));
/** Whether a board can be used for a lesson in English too. */
export const englishBoard = (t: Talk): boolean => ![t.title, ...t.steps.flatMap((s) => [s.name, ...s.draw.flatMap((d) => (d.text && d.do !== 'code' ? [d.text] : []))])].some((x) => wordsOf(x).some((w) => ONLY_HINDI.has(bare(w))));
/** Names that everybody in computing knows. They explain, they claim nothing. */
const COMMON = new Set('I AI API APIs HTTP HTTPS URL URLs JSON HTML CSS SQL PDF CPU RAM ID IDs GPU OK LLM GET POST PUT DELETE PATCH UI OS'.split(' '));

const LIMIT: Partial<Record<Op['do'], [words: number, letters: number]>> = { box: [4, 28], arrow: [4, 24], note: [8, 46], item: [9, 52] };

export function check(talk: Talk, pieces: Piece[], place: Place, style: Style, lang: Lang, words: Lexicon): Proof {
  const problems: Problem[] = [];
  const add = (what: string, hard = false, step?: number): void => void problems.push({ what, ...(hard ? { hard: true as const } : {}), ...(step ? { step } : {}) });
  const byId = new Map(pieces.map((p) => [p.id, p]));
  const source = `${pieces.map((p) => `${p.path.join(' ')}\n${plain(p.block)}\n${p.block.kind === 'code' ? (p.block.file ?? '') : ''}`).join('\n')}\n${place.docs} ${place.chapter} ${place.title} ${place.before.join(' ')}`;
  const low = source.toLowerCase();
  const known = new Set(numbers(source));

  // 1. The board, step by step.
  const boards: Set<string>[] = [];
  let ids = new Set<string>();
  let [things, codeOn] = [0, new Map<string, string>()];
  talk.steps.forEach((s, i) => {
    const nr = i + 1;
    if (!i || s.fresh) [ids, things, codeOn] = [new Set(), 0, new Map()], boards.push(ids);
    if (!s.draw.length) add('Nothing appears on the board. Draw at least one thing.', true, nr);
    if (s.wrong.length) add(`Nobody understands ${s.wrong.map((w) => `"${w}"`).join(', ')} in "draw". A line looks like "box:id text @ words".`, false, nr);
    const at = s.draw.map((d) => d.at ?? 0);
    const need = (id: string | undefined, what: string): void => {
      if (!id || !ids.has(id)) add(`"${what}:" uses the id "${id ?? ''}", but nothing with that id stands on this board. Draw it first, or use an id that is there (${[...ids].join(', ') || 'none yet'}).`, true, nr);
    };
    s.draw.forEach((op) => {
      const most = LIMIT[op.do];
      if (most && op.text && (wordsOf(op.text).length > most[0] || op.text.length > most[1])) add(`The text "${op.text}" is too long for a ${op.do}. At most ${most[0]} words.`, false, nr);
      if (op.do === 'box') {
        if (!op.id || !op.text) return add('A box needs an id and a text.', true, nr);
        if (ids.has(op.id)) add(`The id "${op.id}" stands on this board already. Use a note, or another id.`, false, nr);
        else if (++things === 8) add('There are too many things on this board. Begin a new one with "fresh": true.', false, nr);
        ids.add(op.id);
      } else if (op.do === 'item') {
        if (!op.text) add('A list item needs a text.', true, nr);
        ids.add(op.to || 'list');
      } else if (op.do === 'code') {
        const p = byId.get(op.block ?? '');
        if (p?.block.kind !== 'code') return add(`"${op.block ?? ''}" is no code piece. Code pieces are: ${pieces.filter((x) => x.block.kind === 'code').map((x) => x.id).join(', ') || 'none'}.`, true, nr);
        const [from = 1, to = from] = (op.lines?.match(/\d+/g) ?? ['1', String(linesOf(p.block).length)]).map(Number);
        if (from < 1 || to < from || from > linesOf(p.block).length) add(`${op.block} has only the lines 1 to ${linesOf(p.block).length}.`, true, nr);
        else if (to - from > 15) add(`${to - from + 1} lines of code are too much to read. Show at most 14, the ones you talk about.`, false, nr);
        ids.add(op.block!);
        codeOn.set(op.block!, op.block!);
      } else if (op.do === 'arrow') {
        need(op.from, 'arrow');
        need(op.to, 'arrow');
      } else if (op.do === 'point') {
        if (!codeOn.has(op.to ?? '')) add(`"point:" needs the number of code that stands on this board (${[...codeOn.keys()].join(', ') || 'there is none'}).`, true, nr);
      } else if (op.do === 'run' || op.do === 'fade') (op.path ?? []).forEach((id) => need(id, op.do));
      else if (op.do !== 'note' || op.to) need(op.to, op.do);
      if (op.do === 'note' && !op.text) add('A note needs a text.', true, nr);
    });
    // Something new has to appear often enough.
    const count = wordsOf(s.say).length;
    const steps = [0, ...at.filter((a) => a >= 0).sort((a, b) => a - b), count];
    const gap = Math.max(...steps.slice(1).map((a, k) => a - steps[k]!));
    if (gap > 26 && s.draw.length) add(`For ${gap} words nothing new appears on the board. Draw something in between, or say less.`, false, nr);
  });

  // 2. What is said: speakable, in the right language, in the voice of a person.
  const said = talk.steps.map((s) => s.say).join(' ');
  talk.steps.forEach((s, i) => {
    const nr = i + 1;
    const symbol = /[{}[\]()<>=;`*_#\\|~^@$]|\/\/|::|https?:|\.\w+\(|\w\/\w+\//.exec(s.say);
    if (symbol) add(`"${symbol[0]}" cannot be spoken. Say it in words, and show it on the board.`, true, nr);
    const forms = short(s.say);
    if (forms.length) add(`Say it in full: ${forms.map(([a, b]) => `"${b}" and not "${a}"`).join(', ')}.`, false, nr);
    const slop = SLOP.exec(s.say);
    if (slop) add(`"${slop[0]}" sounds like a machine. Say it like a person.`, false, nr);
    if (/[—–]|\s-\s/.test(s.say)) add('No dashes in "say". Use a comma or a full stop.', false, nr);
    const long = s.say.split(/(?<=[.?!])\s+/).find((x) => wordsOf(x).length > 34);
    if (long) add(`This sentence is too long to speak: "${long.slice(0, 60)}...". Make two of it.`, false, nr);
    if (wordsOf(s.say).length > 75) add(`${wordsOf(s.say).length} words are too many for one step. Make two steps of it.`, false, nr);
    const never = words.never[lang]?.find((w) => new RegExp(`\\b${w}\\b`, 'i').test(s.say));
    if (never) add(`This teacher never says "${never}". Use the everyday word.`, false, nr);
    const same = copied(s.say, low);
    if (same) add(`"${same}" is copied from the docs. Say it in your own words.`, false, nr);
  });
  if (/\p{Script=Devanagari}/u.test(said)) add('Write Hindi in Latin letters.', true);
  const hindi = wordsOf(said).filter((w) => HINDI.has(bare(w))).length / Math.max(1, wordsOf(said).length);
  if (lang === 'hi' && hindi < 0.12) add('This is English. Write Hinglish: Hindi in Latin letters with the technical words in English.', true);
  if (lang === 'en' && hindi > 0.12) add('Write it in English.', true);
  const [least, most] = length(pieces, place.kind);
  const count = wordsOf(said).length;
  if (count < least * 0.8) add(`The lesson has only ${count} words. It needs ${least} to ${most}.`, count < least * 0.5);
  if (count > most * 1.3) add(`The lesson has ${count} words. At most ${most}: say the same shorter.`, count > most * 2);
  const doubt = place.kind === 'doubt';
  if (talk.steps.length < 3 && !doubt) add('Make at least four steps.', false);
  // A picture from daily life at the beginning is fine. A summary of the summary is not.
  if (!doubt) talk.steps.forEach((s, i) => void (i && !s.story && !s.uses.length && add('This step teaches no piece of the docs. Take it out, or put its number into "uses".', false, i + 1)));

  // 3. Nothing that the docs do not say.
  talk.steps.forEach((s, i) => {
    const nr = i + 1;
    const texts = [s.say, ...s.draw.map((d) => (d.do === 'code' || d.do === 'point' ? '' : (d.text ?? '')))].join(' \n ');
    if (!s.story) {
      const wrong = [...new Set(numbers(texts).filter((n) => n > 10 && !known.has(n)))];
      if (wrong.length) add(`The docs do not have the number ${wrong.join(', ')}. Leave it out, or if it is only an example set "story": true and say "let's say".`, true, nr);
    }
    // Names that look like code: camelCase, snake_case, file.ext, call(), --flag.
    const names = texts.match(/--[a-z][\w-]+|\b\w+\(\)|\b[a-z]+[A-Z]\w*\b|\b\w+_\w+\b|\b[\w-]+\.(js|ts|py|rs|go|json|toml|yaml|yml|html|css|md|sh|txt|sql)\b/g) ?? [];
    const odd = [...new Set(names)].filter((n) => !low.includes(n.toLowerCase().replace(/\(\)$/, '')));
    // An answer may go beyond the docs, and says so.
    if (odd.length && !(doubt && s.story)) add(`The docs do not have ${odd.map((n) => `"${n}"`).join(', ')}. Use only names from the source.`, true, nr);
    if (!s.story && lang === 'en') {
      const proper = [...s.say.matchAll(/(?<=[\p{Ll},]\s)\p{Lu}[\p{L}\d+#]+/gu)].map((m) => m[0].replace(/[’']s$/, '')).filter((n) => !COMMON.has(n) && !low.includes(n.toLowerCase()));
      if (proper.length) add(`The docs do not mention ${[...new Set(proper)].join(', ')}. Teach only what they say.`, true, nr);
    }
  });

  // 4. Everything that the docs say.
  const skip = new Map(talk.skipped.map((s) => [s.block, s.why]));
  const taught: Proof['taught'] = {};
  for (const p of pieces) {
    const steps = talk.steps.flatMap((s, i) => (s.uses.includes(p.id) || s.draw.some((d) => d.block === p.id) ? [i] : []));
    const w = weight(p.block);
    if (p.block.kind === 'image' || w < 4) continue;
    const text = plain(p.block);
    if (!steps.length && doubt) continue;
    if (!steps.length) {
      const why = skip.get(p.id);
      if (!why) add(`Piece ${p.id} is missing: "${start(text)}". Teach its point and put "${p.id}" into "uses" of that step.`, true);
      else if (w > 45 && place.kind !== 'aside') add(`Piece ${p.id} is too important to leave out: "${start(text)}". Teach its point.`, true);
      continue;
    }
    taught[p.id] = steps;
    // It is not enough to name the number: words of the piece have to be there too.
    const shown = steps.map((i) => stepText(talk.steps[i]!, byId)).join(' ');
    const own = terms(text);
    const hit = new Set(terms(shown));
    const found = own.filter((t) => hit.has(t)).length;
    if (own.length > 2 && found < Math.min(3, Math.ceil(own.length * 0.12))) add(`Step ${steps.map((i) => i + 1).join(', ')} says that it teaches ${p.id}, but nothing from it is there: "${start(text)}". Teach its point.`, lang === 'en' || !found);
  }
  if (!doubt) for (const p of unseen(talk, pieces, taught)) add(`The code of ${p.id} is never shown. Show the lines that matter.`, true);
  for (const s of talk.steps) for (const id of s.uses) if (!byId.has(id)) add(`There is no piece "${id}".`);
  return { problems, taught, skipped: talk.skipped.filter((s) => byId.has(s.block) && !taught[s.block]) };
}
/** Code that is taught but never shown. If the docs have the same in several forms, one of them is enough. */
export function unseen(talk: Talk, pieces: Piece[], taught: Proof['taught']): Piece[] {
  const shown = new Set(talk.steps.flatMap((s) => s.draw.flatMap((d) => (d.do === 'code' ? [d.block] : []))));
  const code = pieces.filter((p) => p.block.kind === 'code' && weight(p.block) >= 12 && taught[p.id]);
  return code.filter((p, i) => !shown.has(p.id) && !code.some((o, k) => o !== p && (weight(o.block) > weight(p.block) || (weight(o.block) === weight(p.block) && (shown.has(o.id) || k < i)))));
}
const start = (t: string): string => t.replace(/\s+/g, ' ').trim().slice(0, 110);
/** All words of a step: spoken, written on the board, and the code that is shown. Its name alone teaches nothing. */
function stepText(s: TalkStep, byId: Map<string, Piece>): string {
  return [s.say, ...s.draw.map((d) => {
    const p = d.do === 'code' ? byId.get(d.block ?? '') : undefined;
    return p ? `${linesOf(p.block).join('\n')} ${p.block.kind === 'code' ? (p.block.file ?? '') : ''}` : (d.text ?? '');
  })].join(' ');
}
/** Ten words in a row that stand in the docs as well. */
function copied(say: string, low: string): string | undefined {
  const flat = ` ${tokens(low).join(' ')} `;
  const w = tokens(say.toLowerCase());
  for (let i = 0; i + 10 <= w.length; i++) if (flat.includes(` ${w.slice(i, i + 10).join(' ')} `)) return w.slice(i, i + 10).join(' ');
  return undefined;
}
/** One number for "how good", to keep the best of several tries. Less is better. */
export const badness = (p: Proof): number => p.problems.reduce((n, x) => n + (x.hard ? 10 : 1), 0);
