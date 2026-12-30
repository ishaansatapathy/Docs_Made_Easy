// A question of the learner. The places in the docs that fit it are looked up, and the answer is a very short lesson from these places only.
import type { Lang, Style } from '../lib/class/types';
import { AiError, type Ai } from './ai';
import type { Piece } from './prompt';
import type { LessonRow, SectionRow, Store, TalkRow } from './store';
import { weight } from './types';
import { piecesOf, writeLesson, type Progress, type Written } from './write';

/** The writer gets at most so many words of the docs. */
const MOST = 1100;
export interface Answered extends Written { question: string; /** Where in the docs it stands. */ sources: { title: string; url: string }[] }
export interface Doubt { id: string; question: string; lesson: LessonRow; style: Style; lang: Lang }

export async function answer(store: Store, d: Doubt, ai: Ai, onProgress?: (p: Progress) => void): Promise<TalkRow> {
  const row = { lesson: d.id, lang: d.lang, style: d.style, hash: '', model: ai.model, made: Date.now() };
  let done: TalkRow;
  try {
    const [doc, own, found] = await Promise.all([store.doc(d.lesson.doc), piecesOf(store, d.lesson), store.search(d.lesson.doc, d.question, 5)]);
    const pieces = gather(own, found);
    const talk = await writeLesson({ ai, pieces, place: { docs: doc?.title ?? '', chapter: '', title: d.question, kind: 'doubt', nr: 1, of: 1, before: [d.lesson.title] }, style: d.style, lang: d.lang, ...(onProgress ? { onProgress } : {}) });
    const used = new Set(talk.pieces.filter((p) => p.steps.length).map((p) => p.id));
    const sources = new Map<string, string>();
    for (const p of pieces) if (used.has(p.id)) sources.set(`${p.page}${p.anchor ? `#${p.anchor}` : ''}`, p.path.slice(-2).join(', '));
    const answered: Answered = { ...talk, question: d.question, sources: [...sources].map(([url, title]) => ({ title, url })).slice(0, 4) };
    done = { ...row, state: 'ready', talk: answered };
  } catch (e) {
    if (!(e instanceof AiError)) console.error('[engine] doubt', e);
    done = { ...row, state: 'failed', note: e instanceof AiError ? e.message : 'Something went wrong while answering. Try again.' };
  }
  await store.saveTalk(done);
  return done;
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
