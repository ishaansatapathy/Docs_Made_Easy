'use client';
import { useRef, type CSSProperties } from 'react';
import { RISE, RUN, climb } from '@/lib/gait';
import { calm, useMotion, whileSeen } from '@/lib/motion';
import { COLOR, INK, Rough, type Draw } from './Rough';
import { Sprite, sheet, show } from './Sprite';

/** The sections of the Express docs, as they are named in the menu of expressjs.com (December 2026). */
const SECTIONS = [
  'Installing', 'Hello world', 'Express generator', 'Basic routing', 'Serving static files', 'Examples', 'FAQ', 'Routing', 'Writing middleware', 'Using middleware', 'Using template engines',
  'Error handling', 'Debugging', 'Behind proxies', 'Database integration', 'Overriding the Express API', 'Security', 'Moving to Express 4', 'Moving to Express 5', 'Building template engines',
  'Performance best practices', 'Health checks',
];
const N = SECTIONS.length;
/** How far the ground at the top goes on, in stairs. */
const TOP = 15;

const stair = (fill: string): Draw => (rc, w, h, seed) => [rc.rectangle(0, 0, w, h, { seed, stroke: INK, strokeWidth: 2.4, roughness: 0.9, bowing: 0.6, fill, fillStyle: 'solid' })];
/** A flag with a notch, on a pole. */
const flag: Draw = (rc, w, h, seed) => {
  const ink = { seed, stroke: INK, strokeWidth: 3.5, roughness: 1.1, bowing: 1 };
  return [rc.polygon([[8, 8], [w - 6, 16], [w * 0.88, h * 0.21], [w - 6, h * 0.38], [8, h * 0.36]], { ...ink, fill: COLOR.coral, fillStyle: 'solid' }), rc.line(8, 4, 8, h, { ...ink, strokeWidth: 7 })];
};
const tick: Draw = (rc, w, h, seed) => [rc.linearPath([[w * 0.12, h * 0.55], [w * 0.4, h * 0.85], [w * 0.9, h * 0.12]], { seed, stroke: INK, strokeWidth: 4.5, roughness: 1 })];

export function Stairs() {
  const root = useRef<HTMLElement>(null);
  const boy = useRef<HTMLDivElement>(null);
  const joy = useRef<HTMLDivElement>(null);
  const count = useRef<HTMLSpanElement>(null);

  useMotion(root, (el) => {
    const world = el.querySelector<HTMLElement>('.stairs__world')!;
    const steps = [...el.querySelectorAll<HTMLElement>('.stair')];
    const bar = el.querySelector<HTMLElement>('.stairs__bar')!;
    const { hold } = sheet('student-climb');
    let seen = -1;
    const paint = (): void => {
      const box = el.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, -box.top / (box.height - innerHeight)));
      const tall = boy.current!.clientHeight;
      const way = calm() ? N * 0.45 : p * (N + 2.4);
      // One stair more than there are sections: the last one is the ground at the top, where he jumps for joy.
      const up = way >= N + 1;
      const at = up ? { frame: 2, x: (N + 1) * RUN + 0.06, y: (N + 1) * RISE } : climb(way);
      show(boy.current!, 'student-climb', at.frame);
      const [x, y] = [at.x * tall, at.y * tall];
      joy.current!.style.visibility = up ? 'visible' : 'hidden';
      boy.current!.style.visibility = up ? 'hidden' : 'visible';
      if (up) joy.current!.style.transform = `translate3d(${(x - joy.current!.clientWidth * sheet('student-cheer').hold).toFixed(1)}px, ${(-y).toFixed(1)}px, 0)`;
      boy.current!.style.transform = `translate3d(${(x - boy.current!.clientWidth * hold).toFixed(1)}px, ${(-y).toFixed(1)}px, 0)`;
      // On a wide screen the text has the left half for itself.
      const left = innerWidth * (innerWidth < 860 ? 0.36 : 0.57);
      world.style.transform = `translate3d(${(left - (Math.min(way, N + 1) * RUN + 0.3) * tall).toFixed(1)}px, ${(Math.min(way, N + 1) * RISE * tall).toFixed(1)}px, 0)`;
      const done = Math.min(N, Math.floor(way + 0.5));
      if (done === seen) return;
      seen = done;
      steps.forEach((s, i) => s.classList.toggle('done', i < done));
      count.current!.textContent = String(done);
      bar.style.setProperty('--done', String(done / N));
    };
    paint();
    if (calm()) return;
    return whileSeen(el, paint);
  });

  return (
    <section className="stairs" ref={root} style={{ '--n': N } as CSSProperties} aria-labelledby="stairs-title">
      <div className="stairs__stage">
        <div className="stairs__copy">
          <h2 className="display" id="stairs-title">Not one page skipped.</h2>
          <p className="lede">Every section of the docs is on your list, and you tick it off as you go. This is all of Express:</p>
          <p className="stairs__count"><span ref={count}>0</span> / {N} <small>sections done</small></p>
          <div className="stairs__bar" />
        </div>
        <div className="stairs__world">
          <div className="stairs__ground" />
          <ol>
            {SECTIONS.map((name, i) => (
              <li key={name} className="stair" style={{ '--i': i + 1 } as CSSProperties}>
                <div className="stair__plain"><Rough draw={stair('#ffffff')} boil={false} /></div>
                <div className="stair__done"><Rough draw={stair(i % 2 ? COLOR.mint : '#b6dcc6')} boil={false} /></div>
                <span>{name}</span>
                <i className="stair__tick"><Rough draw={tick} boil={false} /></i>
              </li>
            ))}
            <li className="stair stair--top" style={{ '--i': N + 1, '--wide': TOP } as CSSProperties} aria-hidden="true">
              <div className="stair__plain"><Rough draw={stair(COLOR.sun)} boil={false} /></div>
              <div className="stairs__flag"><Rough draw={flag} /><b>Docs done!</b></div>
            </li>
          </ol>
          <Sprite ref={boy} name="student-climb" className="stairs__boy" label="A student climbs the stairs of the docs, every stair is one section" />
          <Sprite ref={joy} name="student-cheer" play={[0, 0, 1, 2, 3, 3, 4, 5, 6, 0, 1, 2, 3, 3, 4, 5, 6, 7, 7, 7, 7, 7]} fps={9} className="stairs__joy" />
        </div>
      </div>
    </section>
  );
}
