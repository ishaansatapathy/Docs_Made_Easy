// A question of the learner. The places in the docs that fit it are looked up, and the answer is a very short lesson from these places only.
import type { Lang, Style } from '../lib/class/types';
import { wayOf } from '../lib/ways';
import { AiError, type Ai } from './ai';
import type { Piece, Place } from './prompt';
import { hash, type LessonRow, type SectionRow, type Store, type TalkRow } from './store';
import { terms } from './check';
import { plain, weight } from './types';
import { good, piecesOf, receive, spent, writeLesson, written, type Progress, type Written } from './write';

/** The writer gets at most so many words of the docs. */
const MOST = 1100;
export interface Answered extends Written { /** The docs it is about. */ doc: string; question: string; /** Where in the docs it stands. */ sources: { title: string; url: string }[]; /** A part of it is not from the docs, but from what the AI knows. */ beyond?: true }
export interface Doubt { id: string; question: string; lesson: LessonRow; style: Style; lang: Lang; /** The step at which they stopped the lesson, from 0. */ at?: number; /** Whose lesson it is, if it was only written for them. */ reader?: string }

/** Goes up when questions are answered in another way, so that an old answer is not taken for a new one. */
const RULES = 2;
/** Words at the beginning of a question that ask for nothing. */
const POLITE = /^((hi|hey|hello|ok|okay|so|and|but|please|pls|plz|sir|bhai|bro|can you|could you|tell me|explain me|explain)[\s,]+)+/i;
const SMALL = /^(a|an|the|please|pls|plz|sir|bhai|bro)$/;
const PAIRS = ['""', "''", '``', '()'];
/** One word without the marks around it. Everything that can be code stays: &str is not str, println! is not println, and ? alone is an operator. */
function word(w: string): string {
  if (!/[\p{L}\p{N}]/u.test(w)) return w;
  const s = w.replace(/[?.,;:\u0964]+$/, '');
  const inner = PAIRS.some((p) => s.startsWith(p[0]!) && s.endsWith(p[1]!)) ? s.slice(1, -1) : s;
  return /^[\p{L}'-]+$/u.test(inner) ? inner.toLowerCase() : inner;
}
/** "Please, what is the borrow checker?" and "What is a borrow checker" are the same question. */
export function same(question: string): string {
  const all = question.normalize('NFKC').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\bwhat's\b/gi, 'what is').replace(/[\s?]+$/, '').trim();
  const words = (t: string): string => t.split(/\s+/).map(word).filter((w) => w && !SMALL.test(w)).join(' ');
  return words(all.replace(POLITE, '')) || words(all) || question.trim();
}
/** Points at something that only the lesson on the screen can explain. */
const HERE = /\b(this|that|these|those|it|its|they|them|he|she|here|there|above|below|same|again|line|step|example|ye|yeh|yah|wo|woh|is|us|isko|isme|ismein|iska|iski|isse|usko|usme|uska|usse|yahan|yaha|wahan|upar|neeche|phir)\b/g;
const ENGLISH_IS = /\b(what|who|why|how|where|when|which) is\b/g;
/**
 * The name of an answer. Two readers who ask the same about the same text get the same name, and with it the answer that is there already.
 * It holds the text of the docs that the answer is made from: if that changes, the old answer is not found any more.
 */
export async function answerId(store: Store, d: Omit<Doubt, 'id'>): Promise<string> {
  const asked = same(d.question);
  const found = await store.search(d.lesson.doc, asked, 5);
  const alone = found.length > 0 && terms(asked).length > 0 && !asked.replace(ENGLISH_IS, '').match(HERE);
  const text = found.map((s) => `${s.id}\n${s.blocks.map(plain).join('\n')}`).join('\n\n');
  return `doubt-${hash(JSON.stringify([d.lesson.doc, d.style, d.lang, asked, hash(text), ...(alone ? [] : [d.lesson.id, d.lesson.hash, d.at ?? 0]), RULES]))}`;
}
/** The answer that is there already, if it is good enough for everybody. */
export async function answered(store: Store, id: string, { style, lang }: Pick<Doubt, 'style' | 'lang'>): Promise<boolean> {
  const row = await store.talk(id, lang, style);
  return row?.state === 'ready' && good(row.talk as Written);
}

/** What an answer is made from. The same step in another way only needs the lesson itself. */
export async function material(store: Store, d: Omit<Doubt, 'id'>): Promise<{ pieces: Piece[]; place: Place }> {
  const [doc, own, found, row] = await Promise.all([store.doc(d.lesson.doc), piecesOf(store, d.lesson), wayOf(d.question) ? [] : store.search(d.lesson.doc, d.question, 5), written(store, d.lesson, d.style, d.lang, d.reader)]);
  // "Why this and not that?" can only be understood with what was said a moment ago.
  const heard = row?.state === 'ready' && row.talk ? (row.talk as Written).talk.steps.slice(0, (d.at ?? 98) + 1).map(({ name, say }) => ({ name, say })) : [];
  return { pieces: gather(own, found), place: { docs: doc?.title ?? '', chapter: '', title: d.question, kind: 'doubt', nr: 1, of: 1, before: [d.lesson.title], ...(heard.length ? { heard } : {}) } };
}
/** Adds the question, and where in the docs the answer stands. */
function dressed(talk: Written, pieces: Piece[], d: Pick<Doubt, 'question' | 'lesson'>): Answered {
  const used = new Set(talk.pieces.filter((p) => p.steps.length).map((p) => p.id));
  const sources = new Map<string, string>();
  for (const p of pieces) if (used.has(p.id)) sources.set(`${p.page}${p.anchor ? `#${p.anchor}` : ''}`, p.path.slice(-2).join(', '));
  return { ...talk, doc: d.lesson.doc, question: d.question, sources: [...sources].map(([url, title]) => ({ title, url })).slice(0, 4), ...(talk.talk.steps.some((s) => s.story && !s.uses.length) ? { beyond: true } : {}) };
}

export async function answer(store: Store, d: Doubt, ai: Ai, onProgress?: (p: Progress) => void): Promise<TalkRow> {
  const row = { lesson: d.id, lang: d.lang, style: d.style, hash: '', model: ai.model, made: Date.now() };
  let done: TalkRow;
  try {
    const { pieces, place } = await material(store, d);
    const talk = await writeLesson({ ai, pieces, place, style: d.style, lang: d.lang, ...(onProgress ? { onProgress } : {}) });
    done = { ...row, state: 'ready', talk: dressed(talk, pieces, d) };
    await spent(store, 'answer', talk);
  } catch (e) {
    if (!(e instanceof AiError)) console.error('[engine] doubt', e);
    done = { ...row, state: 'failed', note: e instanceof AiError ? e.message : 'Something went wrong while answering. Try again.' };
  }
  await store.saveTalk(done);
  return done;
}
/** Takes an answer that somebody's own app has written. It is only for them: nobody else knows its name. */
export async function answerIn(store: Store, d: Doubt, given: unknown, fix: boolean): Promise<{ talk: Written; letter?: string }> {
  const [{ pieces, place }, old] = await Promise.all([material(store, d), store.talk(d.id, d.lang, d.style)]);
  const before = old?.state === 'ready' ? { before: old.talk as Written } : {};
  return receive(store, { row: { lesson: d.id, lang: d.lang, style: d.style, hash: '' }, pieces, place, given, fix, ...before, dress: (t) => dressed(t, pieces, d) });
}
/** What was found comes first, then the lesson itself, until it is enough. */
function gather(own: Piece[], found: SectionRow[]): Piece[] {
  const out: Piece[] = [];
  let words = 0;
  const add = (p: Omit<Piece, 'id'>): void => {
    if (p.block.kind === 'image' || words > MOST || out.some((o) => o.block === p.block || JSON.stringify(o.block) === JSON.stringify(p.block))) return;
    words += weight(p.block);
    out.push({ ...p, id: `b${out.length + 1}` });
  };
  for (const s of found) for (const block of s.blocks) if (words < MOST * 0.7) add({ block, path: s.path, page: s.page, ...(s.anchor ? { anchor: s.anchor } : {}) });
  for (const { id: _, ...p } of own) add(p);
  return out;
}
