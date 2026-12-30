// The docs as a course: chapters, lessons and how much of the docs they hold. For big docs this takes a while, and everybody who opens them asks for it.
import { Recent } from './limits';
import { coverage } from './map';
import type { ChapterRow, DocRow, LessonRow, Store } from './store';

interface Plan { checked: number; blocks: number; held: number; words: number; failed: number; chapters: (ChapterRow & { lessons: Pick<LessonRow, 'id' | 'title' | 'words' | 'kind'>[] })[] }
const place = globalThis as { docsPlans?: Recent<{ store: Store; plan: Promise<Plan> & { checked?: number } }> };
/** The plans of the docs that are opened most. They stay right without a clock: as soon as docs are read again, their time is another one. */
const plans = (place.docsPlans ??= new Recent(60));

async function make(store: Store, { id, checked }: DocRow): Promise<Plan> {
  const [chapters, lessons, sections, pages] = await Promise.all([store.chapters(id), store.lessons(id), store.sections(id), store.pages(id)]);
  const { blocks, held } = coverage(sections, lessons);
  const by = new Map<number, LessonRow[]>();
  for (const l of lessons) by.set(l.chapter, [...(by.get(l.chapter) ?? []), l]);
  return {
    checked, blocks, held, words: pages.reduce((n, p) => n + p.words, 0), failed: pages.filter((p) => p.state === 'failed').length,
    chapters: chapters.map((c) => ({ ...c, lessons: (by.get(c.nr) ?? []).map(({ id: lesson, title, words, kind }) => ({ id: lesson, title, words, kind })) })),
  };
}
/** What this reader sees: the plan, and which lessons are written already. */
export async function courseOf(store: Store, doc: DocRow, reader: string) {
  let known = plans.get(doc.id);
  if (!known || known.store !== store || known.plan.checked !== doc.checked) {
    // The promise is kept, not the result: a hundred people who come at the same moment wait for one and the same work.
    known = { store, plan: Object.assign(make(store, doc), { checked: doc.checked }) };
    plans.set(doc.id, known);
    known.plan.catch(() => plans.drop(doc.id));
  }
  const [{ chapters, checked: _, ...plan }, written] = await Promise.all([known.plan, store.written(doc.id, reader)]);
  const ready = new Map<string, string[]>();
  for (const w of written) ready.set(w.lesson, [...(ready.get(w.lesson) ?? []), `${w.style}-${w.lang}`]);
  return { ...plan, chapters: chapters.map((c) => ({ ...c, lessons: c.lessons.map((l) => ({ ...l, ready: ready.get(l.id) ?? [] })) })) };
}
