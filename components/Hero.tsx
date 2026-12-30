'use client';
import { useRef } from 'react';
import type { RoughSVG } from 'roughjs/bin/svg';
import { walkFrame } from '@/lib/gait';
import { calm, scroll, useMotion, whileSeen } from '@/lib/motion';
import { Heading } from './Heading';
import { LinkBox } from './LinkBox';
import { COLOR, INK, Rough } from './Rough';
import { Sprite, show } from './Sprite';

/** A street of docs. Every page is a tower: [name, width, height, colour]. */
const TOWERS: [string, number, number, string][] = [
  ['Rust', 190, 300, COLOR.coral],
  ['Express', 150, 200, COLOR.paper],
  ['Neo4j', 170, 265, COLOR.sky],
  ['Go', 130, 175, COLOR.paper],
  ['Node.js', 200, 320, COLOR.mint],
  ['React', 150, 215, COLOR.paper],
  ['Postgres', 210, 285, COLOR.sun],
  ['Python', 160, 190, COLOR.paper],
];
const GAP = 64;
const STREET = TOWERS.reduce((sum, [, w]) => sum + w + GAP, 0);
const HIGH = 340;
/** How fast he walks on his own, in body heights a second. */
const PACE = 0.78;

function street(rc: RoughSVG, _w: number, _h: number, seed: number): SVGGElement[] {
  const out: SVGGElement[] = [];
  let x = GAP / 2;
  TOWERS.forEach(([name, w, h, color], i) => {
    const y = HIGH - h;
    const fold = 30;
    const s = seed + i * 11;
    const line = { seed: s, stroke: INK, strokeWidth: 2.2, roughness: 1.2 };
    out.push(rc.polygon([[x, y], [x + w - fold, y], [x + w, y + fold], [x + w, HIGH - 2], [x, HIGH - 2]], { ...line, fill: color, fillStyle: 'solid' }));
    out.push(rc.linearPath([[x + w - fold, y], [x + w - fold, y + fold], [x + w, y + fold]], line));
    // Lines of text instead of windows.
    for (let ly = y + 84, k = 0; ly < HIGH - 24; ly += 21, k++) {
      const share = [0.92, 0.7, 0.85, 0.45][k % 4]!;
      out.push(rc.line(x + 18, ly, x + 18 + (w - 36) * share, ly, { ...line, strokeWidth: 1.6, roughness: 0.9 }));
    }
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.innerHTML = `<text x="${x + 18}" y="${y + 54}" class="tower">${name}</text>`;
    out.push(g);
    x += w + GAP;
  });
  return out;
}

export function Hero() {
  const root = useRef<HTMLElement>(null);
  const walker = useRef<HTMLDivElement>(null);
  useMotion(root, (el) => {
    const man = walker.current!;
    const near = el.querySelector<HTMLElement>('.street__near')!;
    const dust = el.querySelector<HTMLElement>('.street__ground')!;
    show(man, 'student-walk', 2);
    if (calm()) return;
    let way = 0;
    return whileSeen(el, (dt) => {
      const tall = man.clientHeight;
      way += dt * (tall * PACE + scroll.speed * 0.55);
      show(man, 'student-walk', walkFrame(way / tall));
      const wide = near.scrollWidth / 2;
      near.style.transform = `translate3d(${-(((way % wide) + wide) % wide)}px,0,0)`;
      dust.style.backgroundPositionX = `${-way}px`;
    });
  });
  return (
    <section className="hero" id="top" ref={root}>
      <div className="hero__copy">
        <Heading as="h1">Docs, made easy.</Heading>
        <div className="hero__side">
          <p className="lede">Paste a link to any docs. You get them back as short lessons: a voice explains, and the diagram draws itself while you listen.</p>
          <LinkBox />
        </div>
      </div>
      <div className="street">
        <div className="street__near" aria-hidden="true">
          {[0, 1].map((k) => (
            <div key={k} className="street__tile" style={{ aspectRatio: `${STREET} / ${HIGH}` }}>
              <Street />
            </div>
          ))}
        </div>
        <Sprite ref={walker} name="student-walk" still={2} eager className="street__man" label="A student with a bag walks down a long street of docs" />
        <div className="street__ground" />
      </div>
    </section>
  );
}

const Street = () => (
  <svg viewBox={`0 0 ${STREET} ${HIGH}`} className="street__svg" ref={(svg) => {
    if (!svg || svg.childElementCount) return;
    void import('roughjs').then(({ default: rough }) => svg.childElementCount || svg.append(...street(rough.svg(svg), 0, 0, 5)));
  }} />
);
