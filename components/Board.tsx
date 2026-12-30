'use client';
import { useEffect, useRef, useState } from 'react';
import type { gsap as GSAP } from 'gsap';
import { LESSONS, trackId, type TrackId } from '@/lib/class';
import { buildLesson } from '@/lib/class/board';
import timing from '@/lib/class/timing.json';
import { read, type Doc, type Lang, type Style, type Timing } from '@/lib/class/types';
import { calm, whileSeen } from '@/lib/motion';
import { Heading } from './Heading';
import { Sprite, show, type SpriteName } from './Sprite';

const TIMING: Record<TrackId, Timing[]> = timing;
/** The sample chapters. The names are those of the real docs, the first one is the lesson. */
const DOCS: Record<Doc, { name: string; url: string; chapters: string[] }> = {
  rust: { name: 'The Rust Book', url: 'doc.rust-lang.org/book', chapters: ['Why Rust?', 'Hello, Cargo!', 'Variables and mutability', 'What is ownership?', 'References and borrowing', 'The slice type'] },
  rag: { name: 'LangChain docs', url: 'docs.langchain.com', chapters: ['How RAG works', 'Document loaders', 'Text splitters', 'Embedding models', 'Vector stores', 'Retrievers'] },
};
/** The two ways of teaching, and the small picture beside the board: frames while the voice speaks, and while it is quiet. */
const STYLES: Record<Style, { name: string; photo: string; sprite: SpriteName; talk: number[]; rest: number }> = {
  story: { name: 'Hitesh', photo: '/people/hitesh.webp', sprite: 'hitesh-bust', talk: [4, 5, 4, 7, 5, 6, 5, 4], rest: 0 },
  problem: { name: 'Piyush', photo: '/people/piyush.webp', sprite: 'piyush-bust', talk: [1, 2, 5, 1, 2, 6, 5, 2], rest: 0 },
};
const LANGS: [Lang, string][] = [['en', 'English'], ['hi', 'Hinglish']];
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
const keys = <T extends string>(of: Record<T, unknown>): T[] => Object.keys(of) as T[];

interface Open { doc: Doc; style: Style; lang: Lang }
/** Opens a sample lesson from anywhere on the page. What is not named stays as it is. */
export const openLesson = (what: Partial<Open>): void => void window.dispatchEvent(new CustomEvent('lesson', { detail: what }));

export function Board() {
  const [open, setOpen] = useState<Open>({ doc: 'rust', style: 'story', lang: 'en' });
  const sound = useRef(false);
  const pick = (what: Partial<Open>): void => setOpen((was) => ({ ...was, ...what }));
  useEffect(() => {
    const go = (e: Event): void => pick((e as CustomEvent<Partial<Open>>).detail);
    window.addEventListener('lesson', go);
    return () => window.removeEventListener('lesson', go);
  }, []);
  return (
    <section className="class" id="demo">
      <div className="wrap">
        <div className="class__head">
          <div className="class__title">
            <Heading>Press play. Watch it draw.</Heading>
            <p className="lede">Same docs, two teaching styles. Switch and compare. The voices are AI.</p>
          </div>
          <div className="pick" role="group" aria-label="Teaching style">
            {keys(STYLES).map((s) => (
              <button key={s} type="button" suppressHydrationWarning aria-pressed={s === open.style} onClick={() => pick({ style: s })}>
                <img src={STYLES[s].photo} width="54" height="54" alt="" />
                <b>{STYLES[s].name}’s style</b>
              </button>
            ))}
          </div>
        </div>
        <Player key={trackId(open.doc, open.style, open.lang)} open={open} pick={pick} keepSound={sound} />
      </div>
    </section>
  );
}

function Player({ open, pick, keepSound }: { open: Open; pick: (what: Partial<Open>) => void; keepSound: React.RefObject<boolean> }) {
  const { doc, style, lang } = open;
  const id = trackId(doc, style, lang);
  const lesson = LESSONS[doc][style];
  const time = TIMING[id];
  const said = lesson.steps.map((s) => read(lang === 'en' ? s.say.en : s.say.hi[0]).words);
  /** When the last word has been said. */
  const over = time.at(-1)!.end;
  const face = STYLES[style];
  const title = DOCS[doc].chapters[0]!;
  const room = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const say = useRef<HTMLParagraphElement>(null);
  const steps = useRef<HTMLDivElement>(null);
  const tl = useRef<ReturnType<typeof GSAP.timeline> | null>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const [on, setOn] = useState(false);
  const [step, setStep] = useState(0);
  const [sound, setSound] = useState(keepSound.current);
  const stepNow = useRef(0);
  /** The first time with sound it begins again: the start of a story is half of it. */
  const heard = useRef(false);

  /** Starts the lesson, at a time if one is given. With sound the voice leads: its own events start and stop the drawing. */
  const play = (from?: number): void => {
    const line = tl.current;
    const voice = audio.current;
    if (!line || !voice) return;
    if (from !== undefined || line.time() >= over) line.time(from ?? 0);
    setOn(true);
    if (!keepSound.current) {
      line.play();
      return;
    }
    heard.current = true;
    line.pause();
    voice.currentTime = line.time();
    voice.play().catch((e: Error) => {
      // Pressed twice quickly is fine. No sound at all: the lesson goes on in silence.
      if (e.name !== 'AbortError') quiet();
    });
  };
  const pause = (): void => {
    tl.current?.pause();
    audio.current?.pause();
    setOn(false);
  };
  const quiet = (): void => {
    setSound((keepSound.current = false));
    audio.current?.pause();
    tl.current?.play();
  };

  useEffect(() => {
    let gone = false;
    let stop: (() => void) | undefined;
    let started = false;
    const voice = audio.current!;
    // The board measures its texts, so their fonts have to be there first.
    void Promise.all(['34px Excalifont', '550 34px "Hanken Grotesk Variable"', '28px "Comic Mono"'].map((f) => document.fonts.load(f))).then(() => {
      if (gone || !svg.current) return;
      const line = buildLesson(svg.current, lesson, time, lang);
      tl.current = line;
      line.eventCallback('onComplete', () => setOn(false));
      if (calm()) line.progress(1);
      let wait = 0;
      let beat = 0;
      const wide = say.current!.clientWidth / parseFloat(getComputedStyle(say.current!).fontSize) / 0.5;
      const cuts = said.map((words) => pieces(words, wide * (wide < 60 ? 3.6 : 1.9)));
      // Out of sight the lesson waits.
      let left = false;
      stop = whileSeen(room.current!, (dt) => {
        // It begins as soon as the whole drawing can be seen.
        if (!started && !calm() && svg.current!.getBoundingClientRect().bottom < innerHeight + 30) {
          started = true;
          if (line.time() === 0) play();
        }
        if (keepSound.current && !voice.paused && Math.abs(voice.currentTime - line.time()) > 0.07) line.time(voice.currentTime);
        const t = line.time();
        const i = Math.max(0, time.findLastIndex((s) => t >= s.start - 0.05));
        if (i !== stepNow.current) setStep((stepNow.current = i));
        time.forEach((s, k) => (steps.current!.children[k] as HTMLElement).style.setProperty('--done', String(Math.min(1, Math.max(0, (t - s.start) / (s.end - s.start))))));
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
        left = !seen && (line.isActive() || (keepSound.current && !voice.paused));
        if (left) pause();
      });
    });
    return () => {
      gone = true;
      stop?.();
      voice.pause();
      tl.current?.kill();
      tl.current = null;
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
        <div className="player__tabs" role="group" aria-label="Docs">
          {keys(DOCS).map((d) => <button key={d} type="button" suppressHydrationWarning aria-pressed={d === doc} onClick={() => pick({ doc: d })}><b>{DOCS[d].name}</b><span>{DOCS[d].url}</span></button>)}
        </div>
        <div className="player__lang" role="group" aria-label="Language">
          {LANGS.map(([l, name]) => <button key={l} type="button" suppressHydrationWarning aria-pressed={l === lang} onClick={() => pick({ lang: l })}>{name}</button>)}
        </div>
        <button type="button" suppressHydrationWarning className={`player__sound ${sound ? 'is-on' : ''}`} onClick={toggleSound}>
          <svg width="22" height="20" viewBox="0 0 22 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M2 7.5v5h3.5l5 4.5V3l-5 4.5z" fill="currentColor" />
            {sound ? <path d="M14 7c1.5 1.7 1.5 4.3 0 6M17 4c3 3.4 3 8.6 0 12" /> : <path d="M14.5 7.5l5 5M19.5 7.5l-5 5" />}
          </svg>
          {sound ? 'Sound on' : 'Turn sound on'}
        </button>
      </header>
      <aside className="player__side">
        <ol>
          {DOCS[doc].chapters.map((c, i) => <li key={c} aria-current={i ? undefined : 'true'}><i>{i + 1}</i>{c}</li>)}
        </ol>
        <div className="player__face"><Sprite ref={head} name={face.sprite} label={`${face.name} as a doodle`} /></div>
      </aside>
      <svg ref={svg} className="player__svg" viewBox="0 0 1200 600" role="img" aria-label={`A dark board. The diagram for “${title}” draws itself while the voice explains it.`} />
      <audio ref={audio} src={`/lesson/${id}.mp3`} preload="none"
        onPlaying={() => { tl.current?.time(audio.current!.currentTime).play(); setOn(true); }}
        onWaiting={() => tl.current?.pause()}
        onPause={() => { if (keepSound.current && !audio.current?.ended) { tl.current?.pause(); setOn(false); } }}
        onEnded={() => tl.current?.time(over).play()} />
      <div className="player__bar">
        <button type="button" suppressHydrationWarning className="player__play" onClick={() => (on ? pause() : play())} aria-label={on ? 'Pause' : 'Play'}>
          <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">{on ? <path d="M4 2h5v18H4zM13 2h5v18h-5z" fill="currentColor" /> : <path d="M5 1.5v19L20 11z" fill="currentColor" />}</svg>
        </button>
        <p className="player__say" ref={say} key={step} lang={lang === 'hi' ? 'hi-Latn' : undefined}>{said[step]!.map((w, i) => <b key={i}>{w}{' '}</b>)}</p>
        <div className="player__steps" ref={steps}>
          {lesson.steps.map((s, i) => <button key={s.name} type="button" suppressHydrationWarning onClick={() => play(time[i]!.start)} aria-label={s.name} aria-current={i === step ? 'step' : undefined}>{s.name}</button>)}
        </div>
      </div>
    </div>
  );
}
