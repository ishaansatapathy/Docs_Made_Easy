'use client';
import { useRef, type CSSProperties } from 'react';
import { INKS } from '@/lib/ink';
import { calm, gsap, useMotion } from '@/lib/motion';
import { Heading } from './Heading';
import { INK, Rough, box } from './Rough';
import { Sprite, show } from './Sprite';

/** One link after the other goes into the engine. Every round gives one more lesson on the pile. */
const URL = 'expressjs.com';
const LESSONS = [['Routing', INKS.pink], ['Middleware', INKS.green], ['Errors', INKS.yellow], ['Debugging', INKS.blue], ['Security', INKS.white]] as const;
/** The engine at work: it swallows, the gears turn, the lesson goes through the pipe and out. */
const WORK = [1, 1, 2, 2, 3, 4, 5, 3, 4, 5, 3, 4, 5, 6, 6, 7, 7, 7, 0];
const FPS = 8;
/** Places on the drawing of the engine, in shares of its width and height. */
const FUNNEL = [0.27, 0.13] as const;
const PIPE = [0.86, 0.61] as const;

export function How() {
  const root = useRef<HTMLElement>(null);
  const laptop = useRef<HTMLDivElement>(null);
  const engine = useRef<HTMLDivElement>(null);
  const url = useRef<HTMLLIElement>(null);

  useMotion(root, (el) => {
    const slabs = gsap.utils.toArray<HTMLElement>('.how__slab', el);
    if (calm()) return;
    const scene = el.querySelector<HTMLElement>('.how__scene')!;
    const tag = url.current!;
    const word = tag.firstElementChild as HTMLElement;
    const typed = { n: 0 };
    /** A place on a figure, seen from the scene: 0, 0 is its left top corner, 1, 1 the right bottom one. */
    const spot = (fig: HTMLElement, [x, y]: readonly [number, number]) => {
      const [a, b] = [fig.getBoundingClientRect(), scene.getBoundingClientRect()];
      return { x: a.left - b.left + a.width * x, y: a.top - b.top + a.height * y };
    };
    const start = () => { const p = spot(laptop.current!, [0.74, -0.09]); return { x: p.x - tag.offsetWidth / 2, y: p.y - tag.offsetHeight / 2 }; };
    const funnel = () => { const p = spot(engine.current!, FUNNEL); return { x: p.x - tag.offsetWidth / 2, y: p.y - tag.offsetHeight / 2 }; };
    /** How far a slab is from the open end of the pipe when it lies in its place. */
    const out = (slab: HTMLElement) => {
      const pipe = spot(engine.current!, PIPE);
      const stage = spot(slab.parentElement!, [0, 0]);
      return { x: pipe.x - stage.x - slab.offsetLeft - slab.offsetWidth / 2, y: pipe.y - stage.y - slab.offsetTop - slab.offsetHeight / 2 };
    };
    gsap.set(slabs, { autoAlpha: 0 });

    const round = (slab: HTMLElement): gsap.core.Timeline => {
      const tl = gsap.timeline();
      const play = (fig: HTMLElement, name: 'student-laptop' | 'engine', list: number[], fps: number, at?: string): void => {
        const now = { i: 0 };
        tl.fromTo(now, { i: 0 }, { i: list.length - 0.01, duration: list.length / fps, ease: 'none', onUpdate: () => show(fig, name, list[Math.floor(now.i)]!) }, at);
      };
      const boy = laptop.current!;
      tl.set(typed, { n: 0, onComplete: () => void (word.textContent = '') });
      tl.set(tag, { x: () => start().x, y: () => start().y, scale: 1, rotate: -3, autoAlpha: 1 });
      play(boy, 'student-laptop', [0, 1, 0, 2, 1, 2, 0, 1, 2, 3, 1, 2, 0, 1], 9);
      tl.to(typed, { n: URL.length, duration: 1.45, ease: 'none', onUpdate: () => { word.textContent = URL.slice(0, Math.round(typed.n)); gsap.set(tag, { x: start().x }); } }, '<');
      play(boy, 'student-laptop', [4, 4, 5, 5], 9);
      // Up in a bow and down into the funnel.
      tl.to(tag, { x: () => funnel().x, duration: 0.85, ease: 'none' }, '-=0.12');
      tl.to(tag, { y: () => Math.min(start().y, funnel().y) - 70, duration: 0.38, ease: 'power2.out' }, '<');
      tl.to(tag, { y: () => funnel().y, duration: 0.47, ease: 'power2.in' }, '<0.38');
      tl.to(tag, { scale: 0.25, rotate: 28, duration: 0.47, ease: 'power2.in' }, '<');
      tl.set(tag, { autoAlpha: 0 });
      play(engine.current!, 'engine', WORK, FPS);
      play(boy, 'student-laptop', [6, 6, 6, 6, 6, 6, 6, 6, 7, 7, 7, 7], 5, '<');
      // The lesson jumps out of the pipe onto the pile.
      tl.addLabel('out', `<${WORK.indexOf(7) / FPS}`);
      tl.fromTo(slab, { x: () => out(slab).x, scale: 0.2, rotate: -24 }, { x: 0, scale: 1, rotate: 0, duration: 0.62, ease: 'none', immediateRender: false }, 'out');
      tl.fromTo(slab, { y: () => out(slab).y, autoAlpha: 1 }, { y: () => Math.min(out(slab).y, 0) - 46, duration: 0.26, ease: 'power2.out', immediateRender: false }, 'out');
      tl.to(slab, { y: 0, duration: 0.36, ease: 'power2.in' }, 'out+=0.26');
      tl.to(slab, { keyframes: { scaleY: [1, 0.82, 1.06, 1] }, duration: 0.3, ease: 'none' }, 'out+=0.62');
      return tl;
    };
    const all = gsap.timeline({ repeat: -1, repeatDelay: 1.2, scrollTrigger: { trigger: scene, start: 'top 80%', end: 'bottom top', toggleActions: 'play pause resume pause' } });
    slabs.forEach((s) => all.add(round(s)));
    all.to(slabs, { autoAlpha: 0, y: -14, duration: 0.4, stagger: 0.05 }, '+=1.8').set(slabs, { y: 0 });
  });

  return (
    <section className="how" id="how" ref={root}>
      <div className="wrap">
        <div className="how__head">
          <Heading>Docs in. Lessons out.</Heading>
          <p className="lede">However long the docs are, our engine breaks them into lessons you can actually finish.</p>
        </div>
        <ol className="how__scene">
          <li className="how__part">
            <div className="how__stage"><Sprite ref={laptop} name="student-laptop" className="how__laptop" label="A student types the link to the docs into a laptop" /></div>
            <div><h3>Paste a link</h3><p>Docs, an article or a PDF. Whatever you need to learn.</p></div>
          </li>
          <li className="how__part">
            <div className="how__stage"><Sprite ref={engine} name="engine" className="how__engine" label="Our engine: docs go in at the top, gears turn, a lesson comes out of the pipe" /></div>
            <div><h3>The engine reads it</h3><p>Every section. Then it sorts them, so nothing shows up before you are ready for it.</p></div>
          </li>
          <li className="how__part">
            <ol className="how__stage how__pile">
              {LESSONS.map(([name, ink], i) => (
                <li key={name} className="how__slab" style={{ '--chalk': ink, '--turn': `${i % 2 ? 0.9 : -0.8}deg` } as CSSProperties}>
                  <Rough draw={box('#1a1d1b', INK, 2)} boil={false} /><b>{i + 1}</b><span>{name}</span>
                </li>
              ))}
            </ol>
            <div><h3>You learn it</h3><p>One topic, one board. Short lessons, one after the other, until the docs are done.</p></div>
          </li>
          <li aria-hidden="true" className="how__url" ref={url}><span>{URL}</span></li>
        </ol>
      </div>
    </section>
  );
}
