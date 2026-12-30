'use client';
import { useRef, type CSSProperties } from 'react';
import type { Style } from '@/lib/class/types';
import { calm, gsap, useMotion, whileSeen } from '@/lib/motion';
import { openLesson } from './Board';
import { Heading } from './Heading';
import { COLOR, INK, Rough, box } from './Rough';
import { Sprite, type SpriteName } from './Sprite';
import { Thing, type ThingName } from './Thing';

interface Item { thing: ThingName; /** Left, top and width in percent of the world around the person. */ at: [number, number, number]; turn: number }
interface Person { id: string; name: string; style: Style; photo: string; alt: string; back: string; bust: SpriteName; play: number[]; fps: number; items: Item[] }

const PEOPLE: Person[] = [
  {
    id: 'hitesh', name: 'Hitesh Choudhary', back: COLOR.coral, photo: '/people/hitesh.webp', alt: 'Photo of Hitesh Choudhary', bust: 'hitesh-bust',
    style: 'story',
    play: [0, 0, 0, 1, 2, 2, 2, 2, 2, 3, 3, 3, 0, 4, 5, 4, 5, 4, 5, 5, 4, 5, 6, 6, 6, 7, 7, 7], fps: 6,
    items: [
      { thing: 'biscuit', at: [-3, 84, 23], turn: -7 },
      { thing: 'carrier', at: [79, 66, 25], turn: 5 },
      { thing: 'samosa', at: [84, 18, 18], turn: 12 },
      { thing: 'bulb', at: [72, -27, 13], turn: 9 },
      { thing: 'mic', at: [2, 46, 10], turn: -8 },
    ],
  },
  {
    id: 'piyush', name: 'Piyush Garg', back: COLOR.sun, photo: '/people/piyush.webp', alt: 'Photo of Piyush Garg', bust: 'piyush-bust',
    style: 'problem',
    play: [0, 0, 0, 7, 0, 1, 1, 5, 2, 5, 2, 2, 5, 3, 3, 3, 3, 5, 2, 5, 4, 4, 4, 4, 6, 6, 6, 6, 0, 7], fps: 6,
    items: [
      { thing: 'laptop', at: [-5, 66, 26], turn: -6 },
      { thing: 'terminal', at: [80, 4, 23], turn: 7 },
      { thing: 'database', at: [83, 56, 16], turn: 6 },
      { thing: 'braces', at: [-3, 6, 21], turn: -10 },
      { thing: 'seat', at: [73, -27, 14], turn: 8 },
    ],
  },
];

/** The photo is rubbed out in one long zigzag until nothing is left of it. */
const ZIGZAG = Array.from({ length: 13 }, (_, i) => `${i ? 'L' : 'M'}${i % 2 ? 106 : -6} ${-4 + i * 9.2}`).join(' ');

function Card({ p }: { p: Person }) {
  const root = useRef<HTMLDivElement>(null);
  useMotion(root, (el) => {
    const q = gsap.utils.selector(el);
    const line = el.querySelector<SVGPathElement>('.person__line')!;
    const frame = el.querySelector<HTMLElement>('.person__frame')!;
    const clip = q('.person__clip');
    const out = 'inset(-60% -40% 0% -40%)';
    if (calm()) {
      gsap.set(q('.person__photo'), { autoAlpha: 0 });
      gsap.set(clip, { clipPath: out });
      return;
    }
    const long = line.getTotalLength();
    const way = { at: 0 };
    gsap.set(line, { strokeDasharray: `${long} ${long}`, strokeDashoffset: long });
    gsap.set(clip, { clipPath: 'inset(0% 0% 0% 0%)' });
    // The doodle lies under the photo, as big as the person on it. Later it grows out of the frame.
    gsap.set(q('.person__bust'), { scale: 0.8, y: '9%' });
    gsap.set(q('.person__item'), { scale: 0, autoAlpha: 0 });
    gsap.timeline({ scrollTrigger: { trigger: frame, start: 'top 58%', toggleActions: 'play none none none' } })
      .to(way, {
        at: long, duration: 1.9, ease: 'power1.inOut',
        onUpdate: () => void (line.style.strokeDashoffset = String(long - way.at)),
      })
      .to(q('.person__photo'), { autoAlpha: 0, duration: 0.15 })
      .to(clip, { clipPath: out, duration: 0.01 }, '<')
      .to(q('.person__bust'), { scale: 1, y: '0%', duration: 0.9, ease: 'elastic.out(1, 0.5)' }, '<')
      .to(q('.person__item'), { scale: 1, autoAlpha: 1, duration: 0.7, ease: 'back.out(2.2)', stagger: 0.09 }, '<0.12');

    const things = q('.person__float') as HTMLElement[];
    let t = 0;
    return whileSeen(el, (dt) => {
      t += dt;
      things.forEach((thing, i) => {
        const beat = Math.floor(t * 7) / 7;
        thing.style.transform = `translateY(${(Math.sin(beat * 1.7 + i * 1.9) * 7).toFixed(1)}px) rotate(${(p.items[i] ? p.items[i]!.turn + Math.sin(beat * 1.3 + i) * 4 : Math.sin(beat) * 2).toFixed(1)}deg)`;
      });
    });
  });
  return (
    <div className="person" ref={root} style={{ '--back': p.back } as CSSProperties}>
      <div className="person__world">
        <div className="person__frame">
          <div className="person__clip">
            <Rough draw={box(p.back, INK, 3)} />
            <Sprite name={p.bust} play={p.play} fps={p.fps} className="person__bust" label={`${p.name} as a doodle`} />
          </div>
          <svg className="person__photo" viewBox="0 0 100 104" role="img" aria-label={p.alt}>
            <defs>
              <mask id={`rub-${p.id}`} maskUnits="userSpaceOnUse" x="-10" y="-10" width="120" height="124">
                <rect x="-10" y="-10" width="120" height="124" fill="#fff" />
                <path className="person__line" d={ZIGZAG} fill="none" stroke="#000" strokeWidth="21" strokeLinejoin="round" strokeLinecap="round" />
              </mask>
            </defs>
            <image href={p.photo} width="100" height="104" preserveAspectRatio="xMidYMid slice" mask={`url(#rub-${p.id})`} />
          </svg>
        </div>
        {p.items.map(({ thing, at: [left, top, width] }) => (
          <div key={thing} className="person__item" style={{ left: `${left}%`, top: `${top}%`, width: `${width}%` }}>
            <div className="person__float"><Thing name={thing} /></div>
          </div>
        ))}
        {p.id === 'hitesh' && (
          <div className="person__item" style={{ left: '-9%', top: '-34%', width: '36%' }}>
            <div className="person__float"><Sprite name="chai-pour" play={[0, 0, 0, 1, 2, 3, 4, 5, 5, 6, 7, 7, 7, 7, 7, 7, 7, 7]} fps={6} label="A kettle pours tea" /></div>
          </div>
        )}
        {p.id === 'piyush' && <div className="person__item person__bug" style={{ left: '22%', top: '-9%', width: '11%' }}><div className="person__float"><Thing name="bug" /></div></div>}
      </div>
      <h3>{p.name}</h3>
      <a className="btn" href="#demo" onClick={() => openLesson({ style: p.style })}>Watch a sample lesson</a>
    </div>
  );
}

export function Teachers() {
  const root = useRef<HTMLElement>(null);
  useMotion(root, (el) => {
    if (calm()) return;
    const road = el.querySelector<HTMLElement>('.road')!;
    const train = el.querySelector<HTMLElement>('.road__train')!;
    gsap.fromTo(train, { x: () => innerWidth * 0.15 }, { x: () => innerWidth + train.offsetWidth, ease: 'none', scrollTrigger: { trigger: road, start: 'top bottom', end: 'bottom -10%', scrub: 0.6, invalidateOnRefresh: true } });
  });
  return (
    <section className="teach" id="teachers" ref={root}>
      <div className="wrap">
        <div className="teach__head">
          <Heading>Taught the way they teach.</Heading>
          <p className="lede">Choose the style you learn best from, or a plain voice. The docs stay the same, only the explaining changes. We studied more than a hundred of their lectures to get it right.</p>
        </div>
        <div className="teach__two">{PEOPLE.map((p) => <Card key={p.id} p={p} />)}</div>
        <p className="teach__demo">This is a concept demo. Hitesh and Piyush are not part of this product yet.</p>
      </div>
      <div className="road">
        <div className="road__train">
          <p className="road__sign"><Rough draw={box(COLOR.mint, INK, 3)} /><span>A stateless server is like an auto. New ride, no memory of the last one.</span></p>
          <span className="road__rope" />
          <Sprite name="auto-ride" play={[0, 1, 2, 3, 4, 5, 6, 7]} fps={11} className="road__auto" label="An auto rickshaw pulls a sign" />
        </div>
      </div>
    </section>
  );
}
