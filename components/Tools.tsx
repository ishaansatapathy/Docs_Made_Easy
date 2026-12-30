'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Drawing } from '@/engine/diagram';
import { buildLesson, isClose } from '@/lib/class/board';
import { call, type Trouble } from '@/lib/course';
import { calm, whileSeen, type gsap } from '@/lib/motion';
import { Heading } from './Heading';
import { Rough, box } from './Rough';

/** The most tools on one board. What comes later pushes the first one out. */
const MOST = 8;
/** Seconds a finished drawing stays before the next one. */
const STAY = 3;
/** Gets the logos before they are needed. A slow one does not stop the drawing. */
const load = (d: Drawing): Promise<unknown> => Promise.race([
  Promise.all(d.lesson.steps[0]!.draw.map((x) => {
    if (!('logo' in x)) return undefined;
    const img = new Image();
    img.src = `/symbols/${x.logo}.svg`;
    return img.decode().catch(() => undefined);
  })),
  new Promise((ok) => setTimeout(ok, 900)),
]);

/** A board that draws itself while it is seen. from: what comes before this time is there at once. */
function Drawn({ drawing, from, done }: { drawing: Drawing; from: number; done: () => void }) {
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const board = svg.current!;
    let gone = false;
    let seen = false;
    let line: gsap.core.Timeline | undefined;
    let close = false;
    const draw = (at: number): void => {
      line?.kill();
      close = isClose(board);
      line = buildLesson(board, drawing.lesson, drawing.time, 'en').time(at);
      line.eventCallback('onComplete', done);
      if (calm()) line.progress(1, true);
      else if (seen) line.play();
    };
    const size = new ResizeObserver(() => {
      if (line && isClose(board) !== close) draw(line.time());
    });
    size.observe(board);
    void Promise.all([document.fonts.load('550 34px "Hanken Grotesk Variable"'), load(drawing)]).then(() => {
      if (!gone) draw(from);
    });
    const stop = whileSeen(board, () => undefined, (now) => {
      seen = now;
      if (!line || calm()) return;
      if (now) line.play();
      else line.pause();
    });
    return () => {
      gone = true;
      size.disconnect();
      stop();
      line?.kill();
    };
    // Every drawing gets a board of its own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <svg ref={svg} className="tools__svg" viewBox="0 0 1200 600" role="img" aria-label={`A dark board that draws “${drawing.name}”, every tool with its own symbol.`} />;
}

/** Every tool has its original symbol. Anybody can try it here with their own tools. */
export function Tools({ examples }: { examples: Drawing[] }) {
  const field = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(0);
  const [mine, setMine] = useState<{ tools: string[]; drawing: Drawing; from: number }>();
  const [note, setNote] = useState('');
  /** Until somebody touches it, one example comes after the other. */
  const touched = useRef(false);
  const later = useRef(0);
  useEffect(() => () => clearTimeout(later.current), []);

  const show = (i: number): void => {
    clearTimeout(later.current);
    setMine(undefined);
    setNote('');
    setOpen(i);
  };
  const add = async (e: FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault();
    const typed = field.current!.value.split(/\s*(?:,|;|→|->|>|\n)\s*/).map((t) => t.trim().slice(0, 40)).filter(Boolean);
    if (!typed.length) return field.current!.focus();
    touched.current = true;
    clearTimeout(later.current);
    const tools = [...(mine?.tools ?? []), ...typed].slice(-MOST);
    try {
      const drawing = await call<Drawing & { missing: string[] }>(`/api/board?${new URLSearchParams(tools.map((t) => ['tool', t]))}`);
      // What was there before stands there at once, only the new tools are drawn.
      const old = tools.length - typed.length;
      setMine({ tools, drawing, from: old > 0 ? drawing.time[0]!.words[old]! - 0.3 : 0 });
      const missing = drawing.missing.filter((m) => typed.includes(m));
      setNote(missing.length ? `We have no symbol for ${missing.join(' and ')} yet, so it gets a plain box.` : '');
      field.current!.value = '';
    } catch (x) {
      setNote((x as Trouble).message);
    }
  };

  return (
    <section className="tools" id="symbols">
      <div className="wrap">
        <div className="tools__head">
          <div>
            <Heading>Say Docker. See Docker.</Heading>
            <p className="lede">Every tool on the board gets its original symbol. We have more than 3,000 of them, with everything from AWS, Google Cloud and Kubernetes.</p>
          </div>
          <form className="link" onSubmit={(e) => void add(e)}>
            <label className="tools__label" htmlFor="tool">What do you build with?</label>
            <div className="link__row">
              <Rough draw={box('#ffffff')} />
              <input ref={field} suppressHydrationWarning id="tool" type="text" autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={200} placeholder="Next.js, Kafka, S3" onFocus={() => (touched.current = true)} />
              <button className="btn" type="submit" suppressHydrationWarning>Draw it</button>
            </div>
            <p className="link__note" role="status">{note}</p>
          </form>
        </div>
        <div className="tools__board">
          <div className="player__tabs" role="group" aria-label="Drawings">
            {examples.map((d, i) => <button key={d.name} type="button" suppressHydrationWarning aria-pressed={!mine && i === open} onClick={() => { touched.current = true; show(i); }}><b>{d.name}</b></button>)}
            {mine && <button type="button" aria-pressed="true" onClick={() => field.current?.focus()}><b>Your stack</b></button>}
          </div>
          {mine && <button type="button" className="tools__clear" onClick={() => { show(open); field.current?.focus(); }}>Start again</button>}
          {mine
            ? <Drawn key={mine.tools.join()} drawing={mine.drawing} from={mine.from} done={() => undefined} />
            : <Drawn key={open} drawing={examples[open]!} from={0} done={() => { if (!touched.current) later.current = window.setTimeout(() => show((open + 1) % examples.length), STAY * 1000); }} />}
        </div>
      </div>
    </section>
  );
}
