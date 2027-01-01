// The account of the person in this browser. What they did is noted here in any case. If they have signed in, the account knows it too, on every device.
import { useEffect, useState } from 'react';
import { call, note, saveNote } from './course';
import type { Room } from './plans';

export interface Me { ways: { id: 'google'; name: string; /** We have the keys for it. */ on: boolean }[]; person?: { id: string; name: string; email?: string }; /** The apps that may make lessons for them. */ apps?: { line: string; app: string; since: number }[]; /** How many docs they may have lessons made for, if that has an end. */ room?: Room }
/** What the connected app is doing: away means that it is closed or was never told to listen. open: so many lessons and questions wait for it. title: what it writes. */
export type AppNow = { state: 'none' } | { state: 'away' | 'there' | 'writing'; app: string; open: number; title?: string };
/** Docs that somebody has opened, and how far they are. */
export interface Doc { doc: string; title: string; host: string; pages: number; lessons: number; seen: number; opened: number }
/** The two ways through docs: all of them in one go, or chapter by chapter. */
export type Way = 'all' | 'parts';
/** A lesson, and the step in it from 0. */
export interface Spot { lesson: string; step: number }
/** Where somebody has stopped, for each way. way: the one that was used last. */
export interface Marks { way?: Way; all?: Spot; parts?: Spot }
/** Where somebody was in some docs. */
export interface Place { lesson?: string; style?: string; lang?: string; /** The one that was used last comes first. */ marks: (Spot & { way: Way })[]; seen: string[]; asked: Question[] }
interface Question { id: string; lesson: string; question: string; style: string; lang: string }
interface Notes { before?: boolean; docs?: { doc: string; mark?: Spot & { way: Way }; lesson?: string; style?: string; lang?: string; seen?: string[] }[]; asked?: Question[] }

/** The notes that belong to a person, and not to the computer. */
const OURS = ['last ', 'mark ', 'seen ', 'asked '] as const;
const notes = (kind: (typeof OURS)[number]): string[] => Object.keys(localStorage).filter((k) => k.startsWith(kind)).map((k) => k.slice(kind.length));
export function clearNotes(): void {
  for (const kind of OURS) for (const id of notes(kind)) localStorage.removeItem(`${kind}${id}`);
  localStorage.removeItem('account');
}

/** Everything that this browser has noted before it knew the account goes into it, once. */
async function settle({ person }: Me): Promise<void> {
  const known = note('account', '');
  // These notes are of somebody else, or their visit has ended. They are safe in that account.
  if (known && known !== person?.id) clearNotes();
  if (!person || known === person.id) return;
  const asked = notes('asked ').flatMap((lesson) => note<Omit<Question, 'lesson'>[]>(`asked ${lesson}`, []).map(({ id, question, style, lang }) => ({ id, lesson, question, style, lang })));
  await call('/api/me/history', { json: { before: true, asked: asked.slice(0, 100) } satisfies Notes });
  for (const doc of new Set([...notes('last '), ...notes('seen ')])) {
    const lesson = note(`last ${doc}`, '');
    const marks = marksOf(doc);
    // The way that was used last comes last, so it is the newest in the account too.
    for (const way of marks.way === 'all' ? ['parts', 'all'] as const : ['all', 'parts'] as const) if (marks[way]) await call('/api/me/history', { json: { before: true, docs: [{ doc, mark: { way, ...marks[way] } }] } satisfies Notes });
    await call('/api/me/history', { json: { before: true, docs: [{ doc, seen: note<string[]>(`seen ${doc}`, []).slice(0, 2000), ...(lesson ? { lesson } : {}) }] } satisfies Notes });
  }
  saveNote('account', person.id);
}
let asked: Promise<Me> | undefined;
/** The page knew it already when it came, so nobody has to ask. */
export function knowMe(now: Me): void {
  asked ??= settle(now).catch(() => undefined).then(() => now);
}
/** Asked for once on every page. */
export function me(): Promise<Me> {
  asked ??= call<Me>('/api/me').then(async (now) => {
    // If this does not work, the next page tries again. Nothing is lost, it still stands in the browser.
    await settle(now).catch(() => undefined);
    return now;
  }).catch(() => {
    asked = undefined;
    // We do not know who this is. The way to sign in stays open in any case.
    return { ways: [{ id: 'google', name: 'Google', on: true }] } satisfies Me;
  });
  return asked;
}
export function useMe(): Me | undefined {
  const [now, setNow] = useState<Me>();
  useEffect(() => void me().then(setNow), []);
  return now;
}

/** Notes something in the account, if there is one. A lesson never waits for it. */
export const tell = (what: Notes): void => void me().then(({ person }) => (person ? call('/api/me/history', { json: what }) : undefined)).catch(() => undefined);

export const marksOf = (doc: string): Marks => note<Marks>(`mark ${doc}`, {});
/** Remembers where somebody is now, here and in the account. */
export function setMark(doc: string, way: Way, spot: Spot): void {
  saveNote(`mark ${doc}`, { ...marksOf(doc), way, [way]: spot });
  tell({ docs: [{ doc, mark: { way, ...spot } }] });
}

/** The docs that were opened since this page came. After that this browser knows more than what came with the page. */
const opened = new Set<string>();
/** Brings along where the person was in these docs on another device. True as soon as that is clear. */
export function usePlace(doc: string, on: boolean, first?: Place): boolean {
  const [there, setThere] = useState('');
  useEffect(() => {
    if (!on) return;
    let gone = false;
    const get = async (): Promise<void> => {
      if (!(await me()).person) return;
      const now = first && !opened.has(doc) ? first : (await call<Place>(`/api/me/history?doc=${encodeURIComponent(doc)}`));
      if (gone) return;
      if (now.lesson) saveNote(`last ${doc}`, now.lesson);
      if (now.marks[0]) saveNote(`mark ${doc}`, { way: now.marks[0].way, ...Object.fromEntries(now.marks.map(({ way, ...spot }) => [way, spot])) });
      if (now.style && now.lang) saveNote('how', { ...note<object>('how', {}), style: now.style, lang: now.lang });
      saveNote(`seen ${doc}`, [...new Set([...note<string[]>(`seen ${doc}`, []), ...now.seen])]);
      const by = new Map<string, Omit<Question, 'lesson'>[]>();
      for (const { lesson, ...q } of now.asked) by.set(lesson, [...(by.get(lesson) ?? []), q]);
      for (const [lesson, list] of by) saveNote(`asked ${lesson}`, list.slice(0, 12));
      tell({ docs: [{ doc }] });
    };
    // Without an answer the lesson starts with what this browser knows.
    void Promise.race([get().catch(() => undefined), new Promise((ok) => setTimeout(ok, 3000))]).then(() => {
      opened.add(doc);
      if (!gone) setThere(doc);
    });
    return () => {
      gone = true;
    };
    // What the page brought along does not change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, on]);
  return there === doc;
}
