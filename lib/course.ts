// How the pages talk to the engine, and the AI key of the person. The key stays in this browser and travels only with a request.
import { useCallback, useEffect, useState } from 'react';
import type { Block } from '@/engine/types';
import type { Answered } from '@/engine/doubt';
import type { DocsVoice, Voice } from '@/engine/voice';
import type { Written } from '@/engine/write';

export interface CourseLesson { id: string; title: string; words: number; kind: 'idea' | 'list' | 'aside'; /** In which ways it is written already, like "story-en". */ ready: string[] }
export interface CourseChapter { nr: number; title: string; within?: string; lessons: CourseLesson[] }
export interface Course {
  id: string; title: string; url: string; state: 'reading' | 'stopped' | 'ready' | 'failed'; total: number; done: number; note?: string;
  /** How many pieces the docs have, and how many of them are in a lesson. */
  blocks?: number; held?: number; words?: number; failed?: number; chapters?: CourseChapter[];
}
export interface DocsText { id: string; title: string; url: string; words: number; pieces: { id: string; block: Block; path: string[] }[] }
export type TalkState<T = Written> = { state: 'none' } | { state: 'writing'; steps: string[]; doing: 'waiting' | 'writing' | 'correcting' } | { state: 'ready'; talk: T } | { state: 'failed'; note?: string };
export type DoubtState = TalkState<Answered>;
export type { DocsVoice, Voice };

export interface MyAi { company: string; name: string; key: string; model: string }
const PLACE = 'my-ai';
/** The AI that the person has chosen. Without one the engine uses our key. */
export function myAi(): MyAi | undefined {
  try {
    return JSON.parse(sessionStorage.getItem(PLACE) ?? localStorage.getItem(PLACE) ?? 'null') ?? undefined;
  } catch {
    return undefined;
  }
}
export function saveMyAi(ai: MyAi | undefined, keep: boolean): void {
  sessionStorage.removeItem(PLACE);
  localStorage.removeItem(PLACE);
  if (ai) (keep ? localStorage : sessionStorage).setItem(PLACE, JSON.stringify(ai));
}

let made = '';
/** A number for this browser. As long as there is no login, it brings back the lessons that were only written for this reader. */
function reader(): string {
  made ||= note('reader', '') || Array.from(crypto.getRandomValues(new Uint8Array(12)), (n) => n.toString(16).padStart(2, '0')).join('');
  if (note('reader', '') !== made) saveNote('reader', made);
  return made;
}

/** What went wrong, in the words of the engine. kind "key": another AI has to be chosen. */
export class Trouble extends Error {
  kind: string | undefined;
  constructor(message: string, kind?: string) {
    super(message);
    this.kind = kind;
  }
}
/** Asks the engine. ai: send the key along, because something will be written. */
export async function call<T>(path: string, { json, file, ai, key, method }: { json?: object; file?: File; ai?: boolean; key?: string; method?: 'POST' | 'DELETE' } = {}): Promise<T> {
  const mine = ai ? myAi() : undefined;
  const body = file ? new FormData() : json ? JSON.stringify(json) : undefined;
  if (body instanceof FormData) body.set('file', file!);
  let res: Response;
  try {
    res = await fetch(path, {
      method: method ?? (body !== undefined || ai ? 'POST' : 'GET'), cache: 'no-store', ...(body !== undefined ? { body } : {}),
      headers: { 'x-reader': reader(), ...(json ? { 'content-type': 'application/json' } : {}), ...(key ? { 'x-ai-key': key } : {}), ...(mine ? { 'x-ai-company': mine.company, 'x-ai-key': mine.key, 'x-ai-model': mine.model } : {}) },
    });
  } catch {
    throw new Trouble('There is no connection right now.', 'net');
  }
  const answer = await res.json().catch(() => ({ error: 'Something went wrong. Try again.' })) as T & { error?: string; kind?: string };
  if (!res.ok) throw new Trouble(answer.error ?? 'Something went wrong. Try again.', answer.kind);
  return answer;
}

/** Asks for something again and again until it is finished. again: what the engine has just said about it, if anything. */
export function useLive<T>(path: string | undefined, busy: (now: T) => boolean): { now?: T; trouble?: Trouble; again: (now?: T) => void } {
  const [got, setGot] = useState<{ path?: string; now?: T; trouble?: Trouble }>({});
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!path) return;
    let gone = false;
    let timer = 0;
    let [tries, lost] = [0, 0];
    /** Often at the beginning, then slower: a long work is not faster if everybody asks all the time. Nobody looks at a hidden page. */
    const later = (): void => {
      timer = window.setTimeout(() => void ask(), (document.hidden ? 5000 : Math.min(4000, 1100 * 1.05 ** tries++)) * (0.9 + Math.random() / 5));
    };
    const ask = async (): Promise<void> => {
      try {
        const now = await call<T>(path);
        if (gone) return;
        lost = 0;
        setGot({ path, now });
        if (busy(now)) later();
      } catch (e) {
        if (gone) return;
        // A phone in a train is without a net for a moment. That is not the end.
        if ((e as Trouble).kind === 'net' && ++lost < 5) return later();
        setGot({ path, trouble: e as Trouble });
      }
    };
    void ask();
    return () => {
      gone = true;
      clearTimeout(timer);
    };
    // busy says the same for the same answer, always.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, round]);
  const again = useCallback((now?: T): void => {
    if (now) setGot({ ...(path ? { path } : {}), now });
    setRound((n) => n + 1);
  }, [path]);
  // What belongs to another address is old.
  const mine = got.path === path ? got : {};
  return { ...(mine.now ? { now: mine.now } : {}), ...(mine.trouble ? { trouble: mine.trouble } : {}), again };
}

/** A small note in this browser, like the lessons that were seen. */
export function note<T>(key: string, empty: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T | null) ?? empty;
  } catch {
    return empty;
  }
}
export function saveNote(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // A private window may not keep anything. The lesson works without it.
  }
}
