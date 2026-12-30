'use client';
import { useRef, type CSSProperties } from 'react';
import rough from 'roughjs';
import { INKS, strokes, trace, type } from '@/lib/ink';
import { calm, gsap, useMotion, whileSeen } from '@/lib/motion';
import { Heading } from './Heading';
import { COLOR, INK, Rough, type Draw } from './Rough';
import { Sprite, show } from './Sprite';

const NS = 'http://www.w3.org/2000/svg';
/** The lock and the end of the pipe on the drawing of the engine, in shares of its width and height. */
const LOCK = [0.17, 0.635] as const;
const PIPE = [0.86, 0.61] as const;
const FPS = 8;
const START = [1, 2, 2, 3, 4, 5, 3, 4, 5, 3, 4, 5, 6, 6, 7, 7];
const GO_ON = Array.from({ length: 20 }, (_, i) => 3 + (i % 3));

/** Both keys start the same engine. Each one makes a different lesson, so it does not look like one film twice. */
const KEYS = [
  { name: 'Your key', text: 'From any AI provider you already use.', color: COLOR.coral, lesson: ['request', 'middleware', 'like a guard!'] },
  { name: 'Our key', text: 'No account anywhere? Start with ours.', color: COLOR.mint, lesson: ['image', 'container', 'recipe, then the dish'] },
] as const;

/** A key lying on its side: the ring on the left, the teeth on the right. Drawn for 150 by 64. */
const keyShape = (color: string): Draw => (rc, w, _h, seed) => {
  const k = w / 150;
  const metal = { seed, stroke: INK, strokeWidth: 3, roughness: 0.9, bowing: 0.8, fill: color, fillStyle: 'solid' };
  const bar = (x: number, y: number, bw: number, bh: number): SVGGElement => rc.rectangle(x * k, y * k, bw * k, bh * k, metal);
  return [bar(110, 34, 10, 19), bar(127, 34, 10, 24), bar(54, 25, 92, 13), rc.circle(32 * k, 32 * k, 56 * k, metal), rc.circle(26 * k, 32 * k, 17 * k, { ...metal, fill: '#ffffff' })];
};
const plank: Draw = (rc, w, h, seed) => [rc.rectangle(3, 3, w - 6, h - 6, { seed, stroke: INK, strokeWidth: 3, roughness: 1.2, bowing: 0.6, fill: COLOR.sun, fillStyle: 'solid' })];

/** Our engine does the work. Whose AI key starts it makes no difference. */
export function Keys() {
  const root = useRef<HTMLElement>(null);
  const engine = useRef<HTMLDivElement>(null);
  const board = useRef<SVGSVGElement>(null);

  useMotion(root, (el) => {
    let gone = false;
    let tl: gsap.core.Timeline | undefined;
    let stop: (() => void) | undefined;
    void document.fonts.ready.then(() => {
      if (gone) return;
      const svg = board.current!;
      const scene = el.querySelector<HTMLElement>('.keys__line')!;
      const keys = gsap.utils.toArray<HTMLElement>('.keys__key', el);
      const swings = gsap.utils.toArray<HTMLElement>('.keys__swing', el);
      const slab = el.querySelector<HTMLElement>('.keys__slab')!;
      svg.replaceChildren();
      const rc = rough.svg(svg);

      const at = (fig: Element, [x, y]: readonly [number, number]) => {
        const [a, b] = [fig.getBoundingClientRect(), scene.getBoundingClientRect()];
        return { x: a.left - b.left + a.width * x, y: a.top - b.top + a.height * y };
      };
      /** From the nail to the lock, so that the teeth are inside. */
      const way = (i: number) => {
        const lock = at(engine.current!, LOCK);
        const nail = at(swings[i]!, [0.5, 0.5]);
        return { x: lock.x - nail.x - keys[i]!.offsetWidth / 2, y: lock.y - nail.y };
      };
      const draw = (g: SVGGElement, i: number, from: number): void => {
        const [a, b, note] = KEYS[i]!.lesson;
        const pen = { strokeWidth: 4, roughness: 1.3, bowing: 1.3, seed: i + 5 };
        const label = (text: string, x: number, y: number, ink: string, t: number, size = 34): void => {
          const el = document.createElementNS(NS, 'text');
          for (const [k, v] of Object.entries({ x, y, fill: ink, 'font-size': size, 'text-anchor': 'middle', class: 'board__hand' })) el.setAttribute(k, String(v));
          el.textContent = text;
          g.append(el);
          type(tl!, el, t, 0.4);
        };
        trace(tl!, strokes(rc.rectangle(34, 74, 150, 84, { ...pen, stroke: INKS.pink }), g), from, 0.5);
        label(a, 109, 128, INKS.pink, from + 0.4);
        trace(tl!, [...strokes(rc.line(192, 116, 236, 116, { ...pen, stroke: INKS.white }), g), ...strokes(rc.linearPath([[222, 104], [238, 116], [222, 128]], { ...pen, stroke: INKS.white }), g)], from + 0.8, 0.25);
        trace(tl!, strokes(rc.rectangle(246, 74, 240, 84, { ...pen, stroke: INKS.green }), g), from + 1, 0.55);
        label(b, 366, 128, INKS.green, from + 1.5);
        label(note, 260, 222, INKS.yellow, from + 2.1, 36);
      };
      const run = (list: number[], from: number): void => {
        const now = { i: 0 };
        tl!.fromTo(now, { i: 0 }, { i: list.length - 0.01, duration: list.length / FPS, ease: 'none', immediateRender: false, onUpdate: () => show(engine.current!, 'engine', list[Math.floor(now.i)]!) }, from);
      };

      tl = gsap.timeline({ paused: true, repeat: -1 });
      gsap.set(keys, { rotate: 90 });
      gsap.set(slab, { autoAlpha: 0 });
      const LONG = 9.2;
      KEYS.forEach((_, i) => {
        const key = keys[i]!;
        const t = i * LONG;
        const g = svg.appendChild(document.createElementNS(NS, 'g'));
        // Off the nail, over to the engine, in, and turned.
        tl!.to(key, { y: -24, duration: 0.22, ease: 'power2.out' }, t);
        tl!.to(key, { x: () => way(i).x - 34, y: () => way(i).y, rotate: 0, duration: 0.8, ease: 'power2.inOut' }, t + 0.22);
        tl!.to(key, { x: () => way(i).x, duration: 0.16, ease: 'power3.in' }, t + 1.1);
        tl!.to(key, { keyframes: { scaleY: [1, 0.25, -0.6, -1] }, duration: 0.3, ease: 'none' }, t + 1.36);
        run([...START, ...GO_ON, 0], t + 1.6);
        // The lesson leaves the pipe and lands on the board.
        const spit = t + 1.6 + START.indexOf(7) / FPS;
        const to = () => at(svg, [0.5, 0.45]);
        const from = () => at(engine.current!, PIPE);
        tl!.fromTo(slab, { autoAlpha: 1, scale: 0.3, rotate: -20, x: () => from().x, y: () => from().y }, { scale: 1.6, rotate: 0, x: () => to().x, y: () => to().y, duration: 0.45, ease: 'power1.in', immediateRender: false }, spit);
        tl!.to(slab, { autoAlpha: 0, duration: 0.12 }, spit + 0.45);
        draw(g, i, spit + 0.5);
        // Everything back to where it was.
        tl!.to(g, { opacity: 0, duration: 0.3 }, t + LONG - 1.1);
        tl!.to(key, { keyframes: { scaleY: [-1, -0.4, 0.4, 1] }, duration: 0.25, ease: 'none' }, t + LONG - 1.2);
        tl!.to(key, { x: () => way(i).x - 34, duration: 0.16 }, t + LONG - 0.95);
        tl!.to(key, { x: 0, y: 0, rotate: 90, duration: 0.7, ease: 'power2.inOut' }, t + LONG - 0.79);
      });
      if (calm()) {
        tl.time(LONG - 1.3);
        return;
      }
      const wide = new ResizeObserver(() => void tl?.invalidate());
      wide.observe(scene);
      let t = 0;
      const unwatch = whileSeen(scene, (dt) => {
        tl!.totalTime(tl!.totalTime() + dt);
        t += dt;
        // A key on its nail swings a little.
        keys.forEach((key, i) => (swings[i]!.style.rotate = `${Math.abs(Number(gsap.getProperty(key, 'x'))) > 1 ? 0 : (Math.sin(Math.floor(t * 8) / 8 * 2.2 + i * 1.4) * 4).toFixed(1)}deg`));
      });
      stop = () => {
        wide.disconnect();
        unwatch();
      };
    });
    return () => {
      gone = true;
      stop?.();
      tl?.kill();
    };
  });

  return (
    <section className="keys" ref={root}>
      <div className="wrap">
        <div className="keys__head">
          <Heading>Your AI key, or ours.</Heading>
          <p className="lede">Our engine reads the docs and builds the lessons. It needs an AI key to run, so plug in your own or use ours.</p>
        </div>
        <div className="keys__line">
          <div className="keys__rack">
            <div className="keys__plank"><Rough draw={plank} boil={false} /></div>
            {KEYS.map((k) => (
              <div key={k.name} className="keys__one">
                <div className="keys__swing"><div className="keys__key"><Rough draw={keyShape(k.color)} boil={false} /></div></div>
                <h3>{k.name}</h3>
                <p>{k.text}</p>
              </div>
            ))}
          </div>
          <Sprite ref={engine} name="engine" className="keys__engine" label="The key goes into the lock of the engine, gears turn, and a lesson appears on the board" />
          <div className="keys__board"><svg ref={board} viewBox="0 0 520 260" aria-hidden="true" /></div>
          <i className="keys__slab" aria-hidden="true" style={{ '--chalk': INKS.green } as CSSProperties} />
        </div>
      </div>
    </section>
  );
}
