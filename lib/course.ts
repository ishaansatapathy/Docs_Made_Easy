// How the pages talk to the engine, and the AI key of the person. The key stays in this browser and travels only with a request.
import { useCallback, useEffect, useRef, useState } from 'react';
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
export type TalkState<T = Written> = { state: 'none' } | { /** It waits for the app of the person, like Claude Code. listens: the app takes it by itself. */ state: 'asked'; app: string; step: 'open' | 'taken' | 'fixing'; listens: boolean; /** Its board is there already, in the other language. */ same?: boolean } | { state: 'writing'; steps: string[]; doing: 'waiting' | 'writing' | 'correcting' | 'retelling' } | { state: 'ready'; talk: T } | { state: 'failed'; note?: string };
export type DoubtState = TalkState<Answered>;
export type { DocsVoice, Voice };

export interface MyAi { company: string; name: string; key: string; model: string }
const PLACE = 'my-ai';
/** The AI that the person has chosen. Without one they can only watch what is written already. */
export function myAi(): MyAi | undefined {
  try {
    return JSON.parse(sessionStorage.getItem(PLACE) ?? localStorage.getItem(PLACE) ?? 'null') ?? undefined;
  } catch {
    return undefined;
  }
}
/** Tells every part of the page that another AI was chosen. */
const CHANGED = 'my-ai';
export function useMyAi(): MyAi | undefined {
  const [now, setNow] = useState<MyAi>();
  useEffect(() => {
    const look = (): void => setNow(myAi());
    look();
    window.addEventListener(CHANGED, look);
    return () => window.removeEventListener(CHANGED, look);
  }, []);
  return now;
}
export function saveMyAi(ai: MyAi | undefined, keep: boolean): void {
  sessionStorage.removeItem(PLACE);
  localStorage.removeItem(PLACE);
  if (ai) (keep ? localStorage : sessionStorage).setItem(PLACE, JSON.stringify(ai));
  window.dispatchEvent(new Event(CHANGED));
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
  return read<T>(res);
}
async function read<T>(res: Response): Promise<T> {
  const answer = await res.json().catch(() => ({ error: 'Something went wrong. Try again.' })) as T & { error?: string; kind?: string };
  if (!res.ok) throw new Trouble(answer.error ?? 'Something went wrong. Try again.', answer.kind);
  return answer;
}

const LINE_BY_LINE = 'application/x-ndjson';
/** Without HTTP/2 a browser opens only six connections to one server. Some have to stay free for everything else. */
const LINES = 4;
let lines = 0;
/** Hears how something is, and every change until it is finished or the line ends. If the engine has no line for us, it is one answer. */
async function follow<T>(path: string, hear: (now: T) => void, signal: AbortSignal): Promise<void> {
  const open = lines < LINES;
  if (open) lines++;
  try {
    const res = await fetch(path, { cache: 'no-store', signal, headers: { accept: open ? LINE_BY_LINE : 'application/json', 'x-reader': reader() } });
    if (!res.ok || !res.headers.get('content-type')?.startsWith(LINE_BY_LINE)) return hear(await read<T>(res));
    const from = res.body!.pipeThrough(new TextDecoderStream()).getReader();
    let rest = '';
    for (let part = await from.read(); !part.done; part = await from.read()) {
      const all = (rest + part.value).split('\n');
      rest = all.pop()!;
      // An empty line is a sign of life.
      for (const l of all) if (l.trim()) hear(JSON.parse(l) as T);
    }
  } catch (e) {
    throw e instanceof Trouble ? e : new Trouble('There is no connection right now.', 'net');
  } finally {
    if (open) lines--;
  }
}

/** Follows something until it is finished. The engine tells every change by itself. If the line ends early, the page asks again. first: what the page knew already when it came. again: what the engine has just said about it, if anything. */
export function useLive<T>(path: string | undefined, busy: (now: T) => boolean, first?: T): { now?: T; trouble?: Trouble; again: (now?: T) => void } {
  const known = useRef(path && first !== undefined ? { path, now: first } : undefined);
  const [got, setGot] = useState<{ path?: string; now?: T; trouble?: Trouble }>(known.current ?? {});
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!path) return;
    let timer = 0;
    let line: AbortController | undefined;
    let [tries, lost] = [0, 0];
    /** Whether there is still something to hear, and whether there was an answer before. */
    let [on, had] = [true, false];
    /** Often at the beginning, then slower. Never all at the same moment, for example after the server was started again. */
    const later = (): void => {
      if (!document.hidden) timer = window.setTimeout(() => void ask(), Math.min(4000, 1100 * 1.05 ** tries++) * (0.9 + Math.random() / 5));
    };
    const stop = (): void => {
      clearTimeout(timer);
      line?.abort();
    };
    const ask = async (): Promise<void> => {
      stop();
      const mine = (line = new AbortController());
      try {
        await follow<T>(path, (now) => {
          if (mine.signal.aborted) return;
          [lost, tries, had] = [0, 0, true];
          on = busy(now);
          setGot({ path, now });
        }, mine.signal);
        if (!mine.signal.aborted && on) later();
      } catch (e) {
        if (mine.signal.aborted) return;
        // A phone in a train is without a net for a moment, or our server starts again. That is not the end. What is on the page already stays there.
        if ((e as Trouble).kind === 'net' && (++lost < 8 || had)) return later();
        on = false;
        setGot({ path, trouble: e as Trouble });
      }
    };
    // Nobody looks at a hidden page, so it gives its line back. As soon as it is seen again, it asks.
    const seen = (): void => {
      if (document.hidden) stop();
      else if (on) void ask();
    };
    if (!round && known.current?.path === path && !busy(known.current.now)) on = false;
    else void ask();
    document.addEventListener('visibilitychange', seen);
    return () => {
      document.removeEventListener('visibilitychange', seen);
      stop();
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
