'use client';
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import rough from 'roughjs';
import { strokes, trace, type } from '@/lib/ink';
import { calm, gsap, scroll, useMotion, whileSeen } from '@/lib/motion';
import things from '@/lib/things.json';
import { Heading } from './Heading';
import { COLOR, INK, Rough, box } from './Rough';
import type { ThingName } from './Thing';

type P = [number, number];
const NS = 'http://www.w3.org/2000/svg';

/** What a page can draw: shapes one after the other, all in one timeline. */
function pad(svg: SVGSVGElement, tl: gsap.core.Timeline) {
  const rc = rough.svg(svg);
  const line = { stroke: INK, strokeWidth: 3, roughness: 1.3, bowing: 1.3 };
  const add = (tag: string, attrs: Record<string, string | number>): SVGElement => {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    svg.append(el);
    return el;
  };
  /** Everything that was put on the page since mark goes away again. */
  const mark = (): number => svg.childElementCount;
  const wipe = (from: number, to: number, at: number): void => {
    tl.to([...svg.children].slice(from, to), { opacity: 0, duration: 0.2 }, at);
  };
  const fill = (x: number, y: number, w: number, h: number, color: string, at: number): void => {
    const g = rc.rectangle(x, y, w, h, { ...line, stroke: 'none', fill: color, fillStyle: 'solid' });
    svg.append(g);
    tl.fromTo(g, { opacity: 0 }, { opacity: 1, duration: 0.25 }, at);
  };
  const say = (text: string, x: number, y: number, at: number, size = 26, color = INK, code = false, middle = false): void => {
    const el = add('text', { x, y, fill: color, 'font-size': size, class: code ? 'board__code' : 'board__hand', ...(middle ? { 'text-anchor': 'middle' } : {}) }) as SVGTextElement;
    el.textContent = text;
    type(tl, el, at, 0.12 + text.length * 0.022);
  };
  return {
    say,
    mark,
    wipe,
    rect: (x: number, y: number, w: number, h: number, at: number, color?: string, text?: string): void => {
      if (color) fill(x, y, w, h, color, at + 0.25);
      trace(tl, strokes(rc.rectangle(x, y, w, h, line), svg), at, 0.45);
      if (text) say(text, x + w / 2, y + h / 2 + 9, at + 0.4, 26, INK, false, true);
    },
    arrow: (a: P, b: P, at: number, bend: P = [0, 0]): void => {
      const mid: P = [(a[0] + b[0]) / 2 + bend[0], (a[1] + b[1]) / 2 + bend[1]];
      const back = Math.atan2(mid[1] - b[1], mid[0] - b[0]);
      const tip = (t: number): P => [b[0] + Math.cos(back + t) * 16, b[1] + Math.sin(back + t) * 16];
      trace(tl, [...strokes(rc.curve([a, mid, b], line), svg), ...strokes(rc.linearPath([tip(0.5), b, tip(-0.5)], line), svg)], at, 0.4);
    },
    /** A small drawing that stands on y, in the middle of x. */
    dish: (name: ThingName, x: number, y: number, size: number, at: number): void => {
      const { src, w, h } = things[name];
      const k = Math.min(size / w, (size * 1.15) / h);
      const el = add('image', { href: src, x: x - (w * k) / 2, y: y - h * k, width: w * k, height: h * k });
      tl.fromTo(el, { opacity: 0, scale: 0.4, transformOrigin: '50% 100%' }, { opacity: 1, scale: 1, duration: 0.45, ease: 'back.out(2.4)' }, at);
    },
    ball: (points: P[], at: number, color: string): void => {
      const el = add('circle', { cx: points[0]![0], cy: points[0]![1], r: 11, fill: color, stroke: INK, 'stroke-width': 3, opacity: 0 });
      tl.set(el, { opacity: 1 }, at);
      points.slice(1).forEach(([cx, cy], i) => tl.to(el, { attr: { cx, cy }, duration: 0.6, ease: 'power1.inOut' }, at + 0.15 + i * 0.75));
    },
  };
}
type Pad = ReturnType<typeof pad>;

/** The same topic, setTimeout, in four ways. */
const WAYS: { name: string; title: string; text: string; draw: (p: Pad) => void }[] = [
  {
    name: 'Story', title: 'The waiter doesn’t wait',
    text: 'Five people order. Dish three is still cooking. The waiter doesn’t stand there: four and five get their food, and three comes when it is ready.',
    draw: (p) => {
      const x = (n: number): number => 62 + n * 114;
      (['water', 'samosa', null, 'biscuit', 'samosa'] as const).forEach((dish, n) => {
        if (!dish) return;
        const at = 0.2 + n * 0.4 + (n > 2 ? 0.7 : 0);
        p.dish(dish, x(n), 186, 92, at);
        p.say(String(n + 1), x(n), 240, at + 0.2, 34, INK, false, true);
      });
      const from = p.mark();
      p.rect(x(2) - 44, 96, 88, 88, 0.95);
      p.say('still cooking', x(2), 76, 1.3, 23, '#b4491f', false, true);
      p.wipe(from, p.mark(), 3.3);
      p.dish('cloche', x(2), 186, 100, 3.4);
      p.say('3', x(2), 240, 3.6, 34, INK, false, true);
    },
  },
  {
    name: 'Code', title: 'setTimeout means later',
    text: 'setTimeout says: do this later. The lines below don’t wait for it. That is why 2 is printed last.',
    draw: (p) => {
      p.say('console.log(1)', 24, 60, 0.2, 25, INK, true);
      p.say('setTimeout(() => {', 24, 104, 0.7, 25, INK, true);
      p.say('  console.log(2)', 24, 142, 1.2, 25, '#b4491f', true);
      p.say('}, 1000)', 24, 180, 1.6, 25, INK, true);
      p.say('console.log(3)', 24, 224, 1.9, 25, INK, true);
      p.rect(400, 34, 160, 200, 2.3, COLOR.sun);
      p.say('1', 470, 90, 2.9, 38);
      p.say('3', 470, 146, 3.2, 38);
      p.say('2', 470, 208, 4.2, 38, '#a1261a');
    },
  },
  {
    name: 'Diagram', title: 'The event loop keeps order',
    text: 'When the timer is done, the callback joins a queue. The event loop takes it only when the call stack is empty. So even setTimeout(fn, 0) doesn’t run right away.',
    draw: (p) => {
      p.rect(24, 30, 168, 92, 0.2, COLOR.sky, 'call stack');
      p.rect(384, 30, 168, 92, 0.8, COLOR.sun, 'timer');
      p.arrow([200, 76], [374, 76], 1.4);
      p.rect(204, 176, 168, 76, 1.8, COLOR.mint, 'queue');
      p.arrow([468, 130], [382, 214], 2.4, [18, 14]);
      p.arrow([194, 214], [108, 132], 2.8, [-18, 14]);
      p.say('event loop', 22, 236, 3.2, 26, '#a1261a');
      p.ball([[204, 76], [374, 76], [468, 140], [288, 194], [108, 140]], 3.6, COLOR.coral);
    },
  },
  {
    name: 'What if?', title: 'What if I set it to 0 ms?',
    text: 'It still doesn’t run at once. Normal code goes first, then promises, then timers. And heavy work blocks the whole loop, so send it to a worker thread.',
    draw: (p) => {
      p.rect(20, 36, 144, 74, 0.2, COLOR.sky, 'sync code');
      p.arrow([172, 73], [212, 73], 0.8);
      p.rect(220, 36, 154, 74, 1.1, COLOR.mint, 'Promise');
      p.arrow([382, 73], [418, 73], 1.7);
      p.rect(426, 36, 134, 74, 2, COLOR.sun, 'timer');
      p.rect(20, 172, 218, 74, 2.7, COLOR.coral, 'heavy CPU work');
      p.arrow([246, 209], [328, 209], 3.4);
      p.rect(336, 172, 224, 74, 3.7, undefined, 'worker thread');
    },
  },
];

const N = WAYS.length;
/** The slider moves with the page: it rests at every name and goes quickly from one to the next. */
const rest = (x: number): number => {
  const [i, f] = [Math.floor(x), x % 1];
  return i + (f < 0.5 ? 4 * f ** 3 : 1 - 4 * (1 - f) ** 3);
};
/** The other way round: how far to scroll for a place on the slider. */
const unrest = (v: number): number => {
  const [i, g] = [Math.floor(v), v % 1];
  return i + (g < 0.5 ? Math.cbrt(g / 4) : 1 - Math.cbrt((1 - g) / 4));
};
const clamp = (v: number, max: number): number => Math.min(max, Math.max(0, v));

export function Ways() {
  const root = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const pages = useRef<HTMLDivElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  const drag = useRef(false);
  /** The way that was picked by hand. Only used where the section doesn't stay on the screen: little motion, or a very low window. */
  const picked = useRef(0);
  const [way, setWay] = useState(0);
  const now = useRef(0);
  const [ready, setReady] = useState(false);

  /** How far the page scrolls while the section stays on the screen. */
  const room = (): number => root.current!.offsetHeight - stage.current!.offsetHeight;
  const knob = (v: number): void => {
    slider.current!.value = String(v);
    slider.current!.style.setProperty('--at', (v / (N - 1)).toFixed(4));
  };

  useMotion(root, (el) => {
    let gone = false;
    let stop: (() => void) | undefined;
    let lines: gsap.core.Timeline[] = [];
    void document.fonts.ready.then(() => {
      if (gone) return;
      lines = [...pages.current!.querySelectorAll<SVGSVGElement>('.pad__draw')].map((svg, i) => {
        svg.replaceChildren();
        const tl = gsap.timeline({ paused: true });
        WAYS[i]!.draw(pad(svg, tl));
        return tl;
      });
      setReady(true);
      let open = 0;
      let since = 0;
      stop = whileSeen(el, (dt) => {
        const top = el.getBoundingClientRect().top;
        const long = room();
        const x = long > 0 ? clamp(-top / long, 1) * N : picked.current + 0.5;
        const n = Math.min(N - 1, Math.floor(x));
        if (!drag.current) knob(rest(clamp(x - 0.5, N - 1)));
        since += dt;
        if (n !== open) {
          lines[open]!.pause();
          open = n;
          since = 0;
          setWay(n);
        }
        const tl = lines[n]!;
        if (calm()) {
          tl.progress(1);
          return;
        }
        // The page draws itself, and scrolling on hurries it: it is always done before the next one comes.
        if (tl.paused() && since > 0.35 && top < innerHeight * 0.5) tl.play();
        const due = long > 0 ? clamp((x - n - 0.5) / 0.4, 1) : 0;
        if (tl.progress() < due) tl.progress(due);
      });
    });
    return () => {
      gone = true;
      stop?.();
      lines.forEach((tl) => tl.kill());
    };
  });

  // Pages before the open one are flipped up over the rings, like in a real pad.
  useEffect(() => {
    if (!ready) return;
    const all = [...pages.current!.children] as HTMLElement[];
    all.forEach((page, i) => {
      const up = i < way;
      gsap.to(page, { rotateX: up ? 128 : 0, autoAlpha: up ? 0 : 1, duration: calm() ? 0 : 0.75, ease: up ? 'power2.in' : 'power2.out', delay: calm() ? 0 : Math.abs(i - Math.min(way, now.current)) * 0.09, overwrite: true });
    });
    now.current = way;
  }, [way, ready]);

  /** To a place on the slider: the page scrolls there, and the slider follows the page. */
  const go = (v: number, at = false): void => {
    const long = room();
    picked.current = Math.round(v);
    if (long <= 0) knob(at ? v : picked.current);
    else scroll.to(root.current!.getBoundingClientRect().top + scrollY + (long * (unrest(v) + 0.5)) / N, at);
  };
  const grab = (): void => {
    drag.current = true;
    const drop = (): void => {
      removeEventListener('pointerup', drop);
      removeEventListener('pointercancel', drop);
      drag.current = false;
      go(Math.round(Number(slider.current!.value)));
    };
    addEventListener('pointerup', drop);
    addEventListener('pointercancel', drop);
  };
  const keys = (e: KeyboardEvent): void => {
    const to = { ArrowRight: way + 1, ArrowUp: way + 1, ArrowLeft: way - 1, ArrowDown: way - 1, Home: 0, End: N - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    go(clamp(to, N - 1));
  };

  return (
    <section className="ways" ref={root} style={{ '--n': N } as CSSProperties}>
      <div className="ways__stage" ref={stage}>
        <div className="wrap ways__in">
          <div className="ways__copy">
            <Heading>Still stuck? Try another way.</Heading>
            <p className="lede">Same topic, four explanations. Slide to the one that clicks for you.</p>
            <div className="slide">
              <label className="sr" htmlFor="way">Way of explaining</label>
              <input id="way" ref={slider} suppressHydrationWarning type="range" min={0} max={N - 1} step="any" defaultValue={0} onPointerDown={grab} onKeyDown={keys} onChange={(e) => {
                const v = Number(e.target.value);
                e.target.style.setProperty('--at', String(v / (N - 1)));
                go(v, true);
              }} aria-valuetext={WAYS[way]!.name} />
              <div className="slide__names">
                {WAYS.map((w, i) => <button key={w.name} type="button" suppressHydrationWarning onClick={() => go(i)} aria-pressed={i === way}>{w.name}</button>)}
              </div>
            </div>
          </div>
          <div className="pad">
            <div className="pad__back"><Rough draw={box(COLOR.mint, INK, 3)} /></div>
            <div className="pad__pages" ref={pages}>
              {WAYS.map((w, i) => (
                <article key={w.name} className="pad__page" style={{ zIndex: WAYS.length - i }} aria-hidden={i !== way}>
                  <Rough draw={box('#ffffff', INK, 2.5)} boil={false} />
                  <h3>{w.title}</h3>
                  <svg className="pad__draw" viewBox="0 0 580 262" aria-hidden="true" />
                  <p>{w.text}</p>
                </article>
              ))}
            </div>
            <div className="pad__rings" aria-hidden="true">{Array.from({ length: 13 }, (_, i) => <i key={i} />)}</div>
          </div>
        </div>
      </div>
    </section>
  );
}
