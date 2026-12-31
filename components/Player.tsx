'use client';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { gsap as GSAP } from 'gsap';
import { buildLesson, isClose } from '@/lib/class/board';
import { read, type Lang, type Lesson, type Style, type Timing } from '@/lib/class/types';
import { calm, scroll, whileSeen } from '@/lib/motion';
import { Sprite, show, type SpriteName } from './Sprite';

/** The ways of teaching, and the small picture beside the board: frames while the voice speaks, and while it is quiet. */
export const STYLES: Record<Style, { name: string; label: string; how: string; photo: string; sprite: SpriteName; talk: number[]; rest: number }> = {
  story: { name: 'Hitesh', label: 'Hitesh’s style', how: 'A story from daily life first, then the real names.', photo: '/people/hitesh.webp', sprite: 'hitesh-bust', talk: [4, 5, 4, 7, 5, 6, 5, 4], rest: 0 },
  problem: { name: 'Piyush', label: 'Piyush’s style', how: 'The simplest way first, then what breaks, and why.', photo: '/people/piyush.webp', sprite: 'piyush-bust', talk: [1, 2, 5, 1, 2, 6, 5, 2], rest: 0 },
  soft: { name: 'The soft voice', label: 'Soft voice', how: 'Calm and plain, one thought after the other.', photo: '/people/soft.webp', sprite: 'soft-bust', talk: [1, 3, 2, 1, 3, 1, 5, 3], rest: 0 },
};
const LANGS: [Lang, string][] = [['en', 'English'], ['hi', 'Hinglish']];

/** One button for each way of teaching. how: also say what is special about it. */
export function PickStyle<S extends Style>({ style, pick, from, how = false }: { style: S; pick: (s: S) => void; from: readonly S[]; how?: boolean }) {
  return (
    <div className={`pick ${how ? 'pick--how' : ''}`} role="group" aria-label="Teaching style">
      {from.map((s) => (
        <button key={s} type="button" suppressHydrationWarning aria-pressed={s === style} onClick={() => pick(s)}>
          <img src={STYLES[s].photo} width="54" height="54" alt="" />
          <span><b>{STYLES[s].label}</b>{how && <small>{STYLES[s].how}</small>}</span>
        </button>
      ))}
    </div>
  );
}
export function PickLang({ lang, pick }: { lang: Lang; pick: (l: Lang) => void }) {
  return (
    <div className="player__lang" role="group" aria-label="Language">
      {LANGS.map(([l, name]) => <button key={l} type="button" suppressHydrationWarning aria-pressed={l === lang} onClick={() => pick(l)}>{name}</button>)}
    </div>
  );
}
/** The teacher as a doodle, beside the board. */
export function Face({ style, ref }: { style: Style; ref?: RefObject<HTMLDivElement | null> }) {
  return <div className="player__face"><Sprite {...(ref ? { ref } : {})} name={STYLES[style].sprite} label={`${STYLES[style].name} as a doodle`} /></div>;
}

const Full = createContext({ full: false, toggle: (): void => undefined });
/** The place of a player. It can fill the whole screen, and it stays when the lesson or the language changes: so the screen stays full. */
export function Stage({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  /** page: some phones give the whole screen only to videos. There the player covers the page. */
  const [full, setFull] = useState<'' | 'screen' | 'page'>('');
  const y = useRef(0);
  useEffect(() => {
    const change = (): void => setFull((was) => (document.fullscreenElement === box.current ? 'screen' : was === 'screen' ? '' : was));
    document.addEventListener('fullscreenchange', change);
    return () => document.removeEventListener('fullscreenchange', change);
  }, []);
  useEffect(() => {
    if (!full) return;
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setFull((was) => (was === 'page' ? '' : was));
    };
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('keydown', key);
      // Back to where the person was on the page.
      requestAnimationFrame(() => scroll.to(y.current, true));
    };
  }, [full]);
  const toggle = (): void => {
    if (full === 'screen') void document.exitFullscreen();
    else if (full) setFull('');
    else {
      y.current = scrollY;
      const page = (): void => setFull('page');
      if (!document.fullscreenEnabled) return page();
      box.current!.requestFullscreen().then(() => {
        // A board is wide. A phone turns it, if it can.
        const turn = screen.orientation as { lock?: (way: string) => Promise<void> } | undefined;
        if (matchMedia('(pointer: coarse)').matches) turn?.lock?.('landscape').catch(() => undefined);
      }, page);
    }
  };
  return <Full value={{ full: !!full, toggle }}><div ref={box} className={`stage ${full ? `is-full is-${full}` : ''}`} data-lenis-prevent={full ? true : undefined}>{children}</div></Full>;
}
/** The button in the corner of the board. */
export function FullButton() {
  const { full, toggle } = useContext(Full);
  const what = full ? 'Leave full screen' : 'Full screen';
  return (
    <button type="button" suppressHydrationWarning className="player__full" onClick={toggle} aria-label={what} title={what}>
      <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d={full ? 'M8 3v5H3M14 3v5h5M8 19v-5H3M14 19v-5h5' : 'M3 8V3h5M14 3h5v5M19 14v5h-5M8 19H3v-5'} />
      </svg>
    </button>
  );
}

/** Cuts a text into pieces that fit under the board, if possible where a sentence ends. Gives back where every piece begins. */
function pieces(words: string[], room: number): number[] {
  const out = [0];
  let long = 0;
  let good = 0;
  words.forEach((w, i) => {
    long += w.length + 1;
    if (long > room) {
      const cut = good > out.at(-1)! ? good : i;
      out.push(cut);
      long = words.slice(cut, i + 1).reduce((n, x) => n + x.length + 1, 0);
    }
    if (/[.?!]$/.test(w) || (/,$/.test(w) && long > room * 0.6)) good = i + 1;
  });
  return out;
}

export interface PlayerProps {
  lesson: Lesson;
  time: Timing[];
  lang: Lang;
  title: string;
  /** The recorded voice. Without one the lesson runs in silence, at the pace of the teacher. */
  audio?: string;
  /** Whether the person wants sound. Stays when another lesson is opened. */
  keepSound: RefObject<boolean>;
  /** What stands in the head of the player, and in the column on its left. */
  top: ReactNode;
  side?: ReactNode;
  /** Gets a function that jumps to a step. */
  jump?: RefObject<((step: number) => void) | null>;
  /** How much of the lesson has been seen, from 0 to 1. Called when a step begins, and at the end. */
  onSeen?: (share: number) => void;
}

/** Plays one lesson: the board draws itself while the words are said. Give it a key of its own for every lesson. */
export function Player({ lesson, time, lang, title, audio, keepSound, top, side, jump, onSeen }: PlayerProps) {
  const said = lesson.steps.map((s) => read(lang === 'en' ? s.say.en : s.say.hi[0]).words);
  /** When the last word has been said. */
  const over = time.at(-1)!.end;
  const face = STYLES[lesson.style];
  const room = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const say = useRef<HTMLParagraphElement>(null);
  const steps = useRef<HTMLDivElement>(null);
  const tl = useRef<ReturnType<typeof GSAP.timeline> | null>(null);
  const voice = useRef<HTMLAudioElement>(null);
  const [on, setOn] = useState(false);
  const [step, setStep] = useState(0);
  const [sound, setSound] = useState(keepSound.current);
  const stepNow = useRef(0);
  /** The first time with sound it begins again: the start of a story is half of it. */
  const heard = useRef(false);
  const loud = (): boolean => !!audio && keepSound.current;

  /** Starts the lesson, at a time if one is given. With sound the voice leads: its own events start and stop the drawing. */
  const play = (from?: number): void => {
    const line = tl.current;
    if (!line) return;
    if (from !== undefined || line.time() >= over) line.time(from ?? 0);
    setOn(true);
    // One player at a time: the others stop.
    window.dispatchEvent(new CustomEvent('player', { detail: room.current }));
    if (!loud() || !voice.current) {
      line.play();
      return;
    }
    heard.current = true;
    line.pause();
    voice.current.currentTime = line.time();
    voice.current.play().catch((e: Error) => {
      // Pressed twice quickly is fine. No sound at all: the lesson goes on in silence.
      if (e.name !== 'AbortError') quiet();
    });
  };
  const pause = (): void => {
    tl.current?.pause();
    voice.current?.pause();
    setOn(false);
  };
  const quiet = (): void => {
    setSound((keepSound.current = false));
    voice.current?.pause();
    tl.current?.play();
  };

  useEffect(() => {
    let gone = false;
    let stop: (() => void) | undefined;
    let started = false;
    const speaker = voice.current;
    if (jump) jump.current = (i) => play(time[i]?.start);
    const other = (e: Event): void => {
      if ((e as CustomEvent<unknown>).detail !== room.current && tl.current?.isActive()) pause();
    };
    window.addEventListener('player', other);
    let close = false;
    /** Draws the board for the size it has now, and goes on where it was. */
    const draw = (board: SVGSVGElement): void => {
      const was = tl.current;
      const running = was?.isActive();
      was?.kill();
      close = isClose(board);
      const line = (tl.current = buildLesson(board, lesson, time, lang));
      line.eventCallback('onComplete', () => {
        setOn(false);
        onSeen?.(1);
      });
      if (was) line.time(was.time());
      if (running) line.play();
    };
    // How much text fits under the board changes with its size. A phone that is turned also gets another camera.
    let cuts: number[][] = [];
    const size = new ResizeObserver(() => {
      if (!say.current || !svg.current) return;
      if (tl.current && isClose(svg.current) !== close) draw(svg.current);
      const wide = say.current.clientWidth / parseFloat(getComputedStyle(say.current).fontSize) / 0.5;
      cuts = said.map((words) => pieces(words, wide * (wide < 60 ? 3.6 : 1.9)));
    });
    size.observe(room.current!);
    // The board measures its texts, so their fonts have to be there first.
    void Promise.all(['34px Excalifont', '550 34px "Hanken Grotesk Variable"', '28px "Comic Mono"'].map((f) => document.fonts.load(f))).then(() => {
      if (gone || !svg.current) return;
      draw(svg.current);
      if (calm()) tl.current!.progress(1);
      let wait = 0;
      let beat = 0;
      // Out of sight the lesson waits.
      let left = false;
      stop = whileSeen(room.current!, (dt) => {
        // It has just been taken off the page, or put there.
        const line = tl.current;
        if (!line || !steps.current || !cuts.length) return;
        // It begins as soon as the whole drawing can be seen. Behind a full screen or a question nothing begins.
        if (!started && !calm() && svg.current!.getBoundingClientRect().bottom < innerHeight + 30 && (!document.querySelector('.is-full') || room.current!.closest('.is-full')) && !document.querySelector('dialog[open]')) {
          started = true;
          if (line.time() === 0) play();
        }
        if (loud() && speaker && !speaker.paused && Math.abs(speaker.currentTime - line.time()) > 0.07) line.time(speaker.currentTime);
        const t = line.time();
        const i = Math.max(0, time.findLastIndex((s) => t >= s.start - 0.05));
        if (i !== stepNow.current) {
          setStep((stepNow.current = i));
          onSeen?.(i / time.length);
        }
        time.forEach((s, k) => (steps.current?.children[k] as HTMLElement | undefined)?.style.setProperty('--done', String(Math.min(1, Math.max(0, (t - s.start) / (s.end - s.start))))));
        // The words light up as they are said.
        const now = Math.max(0, time[i]!.words.findLastIndex((w) => t >= w - 0.05));
        const from = cuts[i]!.findLast((c) => c <= now) ?? 0;
        const to = cuts[i]!.find((c) => c > now) ?? 1e9;
        ([...say.current!.children] as HTMLElement[]).forEach((w, k) => {
          w.hidden = k < from || k >= to;
          w.classList.toggle('on', t >= (time[i]!.words[k] ?? 1e9));
        });
        wait -= dt;
        if (wait > 0) return;
        wait = 0.22;
        const talking = line.isActive() && t < over;
        show(head.current!, face.sprite, talking ? face.talk[beat++ % face.talk.length]! : face.rest);
      }, (seen) => {
        if (seen && left) play();
        left = !seen && (!!tl.current?.isActive() || (loud() && !!speaker && !speaker.paused));
        if (left) pause();
      });
    });
    return () => {
      gone = true;
      stop?.();
      size.disconnect();
      window.removeEventListener('player', other);
      speaker?.pause();
      tl.current?.kill();
      tl.current = null;
      if (jump) jump.current = null;
    };
    // A player is made for one lesson and never gets another.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleSound = (): void => {
    if (keepSound.current) {
      quiet();
      return;
    }
    setSound((keepSound.current = true));
    // Later on from the start of the step, not from the middle of a word.
    play(heard.current && tl.current && tl.current.time() < over ? time[stepNow.current]!.start : 0);
  };

  return (
    <div className="player" ref={room}>
      <header className="player__top">
        {top}
        {audio && (
          <button type="button" suppressHydrationWarning className={`player__sound ${sound ? 'is-on' : ''}`} onClick={toggleSound}>
            <svg width="22" height="20" viewBox="0 0 22 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M2 7.5v5h3.5l5 4.5V3l-5 4.5z" fill="currentColor" />
              {sound ? <path d="M14 7c1.5 1.7 1.5 4.3 0 6M17 4c3 3.4 3 8.6 0 12" /> : <path d="M14.5 7.5l5 5M19.5 7.5l-5 5" />}
            </svg>
            {sound ? 'Sound on' : 'Turn sound on'}
          </button>
        )}
      </header>
      <aside className="player__side">
        {side}
        <Face style={lesson.style} ref={head} />
      </aside>
      <svg ref={svg} className="player__svg" viewBox="0 0 1200 600" role="img" aria-label={`A dark board. The diagram for “${title}” draws itself while the voice explains it.`} />
      <FullButton />
      {audio && (
        <audio ref={voice} src={audio} preload="none"
          onPlaying={() => { tl.current?.time(voice.current!.currentTime).play(); setOn(true); }}
          onWaiting={() => tl.current?.pause()}
          onPause={() => { if (keepSound.current && !voice.current?.ended) { tl.current?.pause(); setOn(false); } }}
          onEnded={() => tl.current?.time(over).play()} />
      )}
      <div className="player__bar">
        <button type="button" suppressHydrationWarning className="player__play" onClick={() => (on ? pause() : play())} aria-label={on ? 'Pause' : 'Play'}>
          <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">{on ? <path d="M4 2h5v18H4zM13 2h5v18h-5z" fill="currentColor" /> : <path d="M5 1.5v19L20 11z" fill="currentColor" />}</svg>
        </button>
        <p className="player__say" ref={say} key={step} lang={lang === 'hi' ? 'hi-Latn' : undefined}>{said[step]!.map((w, i) => <b key={i}>{w}{' '}</b>)}</p>
        <div className="player__steps" ref={steps}>
          {lesson.steps.map((s, i) => <button key={i} type="button" suppressHydrationWarning onClick={() => play(time[i]!.start)} aria-label={s.name} aria-current={i === step ? 'step' : undefined}>{s.name}</button>)}
        </div>
      </div>
    </div>
  );
}
