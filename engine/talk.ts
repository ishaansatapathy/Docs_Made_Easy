// What the writer gives back: the words of the lesson, and for every step a list of what appears on the board. "box:app Express app @ your app": a box, on the words "your app".
// No positions: those come from the layout.
import { z } from 'zod';
import { isSymbol } from './symbols';

export const COLORS = ['white', 'grey', 'pink', 'green', 'yellow', 'blue', 'violet'] as const;
export const DOES = ['box', 'arrow', 'note', 'code', 'point', 'item', 'good', 'bad', 'run', 'fade'] as const;

/** One thing that happens on the board. */
export interface Op {
  do: (typeof DOES)[number];
  /** The word on which it happens, from 0. The same word as before: right after the thing before. */
  at?: number;
  id?: string;
  text?: string;
  from?: string;
  to?: string;
  /** The symbol that the writer wants, like "user" or "aws-lambda". */
  icon?: string;
  color?: string;
  dashed?: boolean;
  /** Code: the number of the piece of the docs, and its lines, like "2-7". */
  block?: string;
  lines?: string;
  path?: string[];
}
export const wordsOf = (text: string): string[] => text.split(/\s+/).filter(Boolean);
/** A word without its dress. */
export const bare = (w: string): string => w.toLowerCase().normalize('NFC').replace(/['’]s$/u, '').replace(/[^\p{L}\p{M}\p{N}+#]+/gu, '');

/** Takes the tags out of a text: "#green", "#docker", "#dashed". A # that means something else, like "#top", stays. */
export function untag(text: string): Pick<Op, 'text' | 'color' | 'icon' | 'dashed'> & { text: string } {
  const out: Pick<Op, 'color' | 'icon' | 'dashed'> = {};
  const rest = ` ${text}`.replace(/\s#([\w+.-]+)(?=\s|$)/g, (whole, tag: string) => {
    const t = tag.toLowerCase();
    if ((COLORS as readonly string[]).includes(t)) out.color = t;
    else if (t === 'dashed') out.dashed = true;
    else if (t !== 'none' && !isSymbol(t)) return whole;
    else if (t !== 'none') out.icon = t;
    return '';
  });
  return { ...out, text: rest.trim() };
}
/** One line of the drawing: "arrow:app>db saves #green @ saves it". */
function line(raw: string): { op: Op; on: string } | undefined {
  const [, what = '', all = ''] = /^\W*(\w+)\s*:\s*([^]*)$/.exec(raw.replace(/[{}]\s*$/, '')) ?? [];
  const kind = what.toLowerCase() as Op['do'];
  if (!DOES.includes(kind)) return undefined;
  const cut = all.lastIndexOf(' @ ');
  const on = cut < 0 ? '' : all.slice(cut + 3).trim();
  const { text: rest, ...tags } = untag(cut < 0 ? all : all.slice(0, cut));
  const op: Op = { do: kind, ...tags };
  // Ids that belong together stand together: a>b, or a, b.
  const [, first = '', more = ''] = /^((?:[^\s>→,]|\s*(?:->|[>→,])\s*)+)\s*([^]*)$/.exec(rest) ?? [];
  const ids = first.split(/\s*(?:->|[>→,])\s*/).filter(Boolean).map((x) => x.toLowerCase());
  const [id = '', to = ''] = ids;
  const text = more.trim();
  const words = text ? { text } : {};
  const lines = /\d/.test(text) ? { lines: text } : {};
  if (kind === 'arrow') return { on, op: { ...op, from: id, to, ...words } };
  if (kind === 'run' || kind === 'fade') return { on, op: { ...op, path: [...ids, ...text.toLowerCase().split(/[\s,>→]+/).filter(Boolean)] } };
  if (kind === 'code') return { on, op: { ...op, id, block: id, ...lines } };
  if (kind === 'point') return { on, op: { ...op, to: id, ...lines } };
  if (kind === 'box') return { on, op: { ...op, id, text: text || id } };
  return { on, op: { ...op, to: id, ...words } };
}
/** The ids that have to be on the board before this can happen. An arrow has the id "a>b". */
const needs = (op: Op): string[] => (op.do === 'item' ? [] : [op.from, op.to, ...(op.path ?? []), ...(op.do === 'run' ? op.path!.slice(1).flatMap((b, i) => [`${op.path![i]}>${b}`, `${b}>${op.path![i]}`]) : [])].filter((id) => id !== undefined));
/** The id that is on the board after this. */
const gives = (op: Op): string | undefined => (op.do === 'arrow' ? `${op.from}>${op.to}` : op.do === 'item' ? op.to || 'list' : op.id);

/** Finds the word on which every thing appears: the words behind the @, else a word of its own text. Else it comes right after the thing before. */
function place(say: string, list: { op: Op; on: string }[]): Op[] {
  const said = wordsOf(say).map(bare);
  const find = (words: string[], from: number): number => {
    for (let i = from; words.length && i + words.length <= said.length; i++) if (words.every((w, k) => said[i + k] === w)) return i;
    return -1;
  };
  const longest = (words: string[]): string[] => words.filter((w) => w.length > 2).sort((a, b) => b.length - a.length).slice(0, 1);
  const born = new Map<string, number>();
  let before = 0;
  const all = list.map(({ op, on }) => {
    const wanted = wordsOf(on).map(bare).filter(Boolean);
    const own = op.text && op.do !== 'code' ? longest(wordsOf(op.text).map(bare)) : [];
    let at = -1;
    for (const words of [wanted, longest(wanted), own]) for (const from of [before, 0]) if (at < 0) at = find(words, from);
    before = at < 0 ? before : at;
    const id = gives(op);
    if (id && !born.has(id)) born.set(id, before);
    return { ...op, at: before };
  });
  // Nothing can be used before it is there, in whatever order the writer has listed it.
  const wait = all.map((op) => ({ ...op, at: Math.max(op.at, ...needs(op).map((id) => born.get(id) ?? 0)) })).sort((a, b) => a.at - b.at);
  const out: Op[] = [];
  const there = new Set<string>();
  while (wait.length) {
    const next = wait.findIndex((op) => needs(op).every((id) => there.has(id) || !born.has(id)));
    const [op] = wait.splice(Math.max(0, next), 1);
    there.add(gives(op!) ?? '');
    out.push({ ...op!, at: Math.max(op!.at, out.at(-1)?.at ?? 0) });
  }
  return out;
}
/** Puts things that have got new words into a possible order again, without changing the list: nothing happens before what it needs is there. */
export function settled(ops: Op[]): Op[] {
  const born = new Map<string, number>();
  return ops.map((op) => {
    const at = Math.max(op.at ?? 0, ...needs(op).map((id) => born.get(id) ?? 0));
    const id = gives(op);
    if (id && !born.has(id)) born.set(id, at);
    return { ...op, at };
  });
}
/** "n1" says nothing to anybody. A word like "browser" can stand in a box as it is. */
const says = (id: string): boolean => id.replace(/\P{L}/gu, '').length > 2;
const plain = (id: string): string => id.replace(/[-_]/g, ' ');
/** Small slips are put right here, without asking the writer again: a thing that is used but was never drawn, one that is drawn twice, two things with one id. isCode: is this the number of a code piece? */
export function mend(steps: TalkStep[], isCode: (id: string) => boolean): TalkStep[] {
  let board = new Map<string, string>();
  let rings = new Set<string>();
  /** Which thing an id means now: "cmd" was one command, and later another one. */
  let now = new Map<string, string>();
  /** What was added here and not by the writer. */
  let added = new Set<string>();
  const newest = (id: string): string => {
    const to = now.get(id) ?? id;
    const first = to.replace(/-\d+$/, '');
    return board.has(to) || !board.has(first) ? to : (now.get(first) ?? first);
  };
  return steps.map((s, i) => {
    if (!i || s.fresh) [board, rings, now, added] = [new Map(), new Set(), new Map(), new Set()];
    const draw = s.draw.flatMap((written): Op[] => {
      const op = { ...written };
      if (op.do === 'box') {
        const { id = '', text = '' } = op;
        const before = newest(id);
        // The same thing again, or one that had to be there earlier already.
        if (board.get(before) === text || added.has(before)) return [];
        if (board.has(before)) {
          const first = id.replace(/-\d+$/, '');
          let nr = 2;
          while (board.has(`${first}-${nr}`)) nr++;
          now.set(first, (op.id = `${first}-${nr}`));
        } else if (text === plain(id)) added.add(id);
      } else if (op.do !== 'item' && op.do !== 'code') {
        if (op.from) op.from = newest(op.from);
        if (op.to) op.to = newest(op.to);
        if (op.path) op.path = op.path.map(newest);
      }
      // One ring around a thing is enough.
      if (op.do === 'good' || op.do === 'bad') {
        if (rings.has(`${op.do} ${op.to}`)) return [];
        rings.add(`${op.do} ${op.to}`);
      }
      const lost = [op.from, op.to, ...(op.path ?? [])].filter((id) => op.do !== 'item' && !!id && !board.has(id)) as string[];
      if (op.do === 'fade' && lost.length) return lost.length === op.path!.length ? [] : [{ ...op, path: op.path!.filter((id) => board.has(id)) }];
      const id = gives(op);
      if (id) board.set(id, op.text ?? '');
      if (!lost.every((x) => isCode(x) || (op.do !== 'point' && says(x)))) return [op];
      const [a = 1, b = a] = (op.lines?.match(/\d+/g) ?? []).map(Number);
      return [...[...new Set(lost)].map((x): Op => {
        board.set(x, x);
        added.add(x);
        return { at: op.at ?? 0, id: x, ...(isCode(x) ? { do: 'code', block: x, ...(op.lines ? { lines: `${Math.max(1, a - 3)}-${b + 3}` } : {}) } : { do: 'box', text: plain(x) }) };
      }), op];
    });
    return { ...s, draw };
  });
}

/** Writers leave fields empty in many ways: null, "", "none". All of them mean: not there. */
export const maybe = <T extends z.ZodType>(t: T) => z.preprocess((v) => (v === null || (typeof v === 'string' && /^(none|null|)$/i.test(v.trim())) ? undefined : v), t.optional());
const word = z.preprocess((v) => (typeof v === 'number' ? String(v) : v), z.string());
const Raw = z.object({
  name: z.string().min(1),
  /** Begins an empty board. */
  fresh: maybe(z.boolean().catch(false)),
  /** An example from daily life. Its numbers and names do not have to be in the docs. */
  story: maybe(z.boolean().catch(false)),
  /** The pieces of the docs that this step teaches. */
  uses: z.preprocess((v) => v ?? [], z.array(word)),
  say: z.string().min(1),
  /** What appears on the board, line by line. */
  draw: z.preprocess((v) => v ?? [], z.array(word)),
});
/** Dashes are not spoken. Quotation marks neither. */
export const speakable = (say: string): string => say.replace(/\s*[—–]\s*/g, ', ').replace(/[“”"]/g, '').replace(/\s+/g, ' ').trim();
const step = <T extends z.infer<typeof Raw>>({ draw: raw, ...s }: T) => {
  const say = speakable(s.say);
  const lines = raw.map((l) => ({ l, is: line(l) }));
  return { ...s, name: s.name.trim(), say, uses: [...new Set(s.uses.map((u) => u.replace(/\W/g, '').toLowerCase()))], raw, draw: place(say, lines.flatMap((x) => (x.is ? [x.is] : []))), wrong: lines.filter((x) => !x.is).map((x) => x.l) };
};
/** A step of the lesson. raw: the drawing as the writer wrote it. wrong: lines of it that nobody understands. */
export type TalkStep = ReturnType<typeof step<z.infer<typeof Raw>>>;
/** The same step with other words. Everything on its board finds its word again. */
export const resay = (s: TalkStep, say: string): TalkStep => step({ ...s, say, draw: s.raw });
export interface Talk { title: string; steps: TalkStep[]; /** Pieces of the docs that are left out on purpose. */ skipped: { block: string; why: string }[]; /** One question to think about at the end. */ question?: { ask: string; answer: string } }

const skipped = z.preprocess((v) => v ?? [], z.array(z.object({ block: word, why: z.string() })));
export const Talk = z.object({ title: z.string().min(1), steps: z.array(Raw.transform(step)).min(1), skipped, question: maybe(z.object({ ask: z.string(), answer: z.string() })) });
/** A correction names only the steps that change. */
export const Fix = z.object({ steps: z.array(Raw.extend({ nr: z.coerce.number(), /** Empty: the step is taken out. */ say: z.string() }).transform(step)), skipped });

type Schema = { [key: string]: unknown };
export const text = { type: 'string' };
export const list = (items: Schema): Schema => ({ type: 'array', items });
/** Every field has to be there: the strict modes of all companies want that. */
export const of = (properties: { [key: string]: Schema }): Schema => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const fields = { name: text, story: { type: 'boolean' }, fresh: { type: 'boolean' }, uses: list(text), say: text, draw: { ...list(text), minItems: 1 } };
const left = list(of({ block: text, why: text }));
export const SHAPE = of({ title: text, steps: list(of(fields)), skipped: left, question: of({ ask: text, answer: text }) });
export const FIX = of({ steps: list(of({ nr: { type: 'number' }, ...fields })), skipped: left });
