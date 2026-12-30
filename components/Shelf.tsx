'use client';
import { useEffect, useRef, useState } from 'react';
import { calm, whileSeen } from '@/lib/motion';
import { Heading } from './Heading';
import { COLOR, INK, Rough, box } from './Rough';
import { Sprite } from './Sprite';

/** Docs as books: name, address, the question the first lesson starts with, width, height, colour, and the symbol on its sticker. */
const BOOKS: [name: string, url: string, why: string, w: number, h: number, color: string, logo?: string][] = [
  ['Rust', 'doc.rust-lang.org/book', 'Who owns this memory?', 88, 330, COLOR.coral, 'rust'],
  ['Go', 'go.dev/doc', 'How do a thousand things run at once?', 62, 250, COLOR.sky, 'go'],
  ['Node.js', 'nodejs.org/docs', 'One thread, so many requests?', 84, 300, COLOR.mint, 'nodejs'],
  ['Express', 'expressjs.com', 'Who sees the request first?', 66, 270, COLOR.paper, 'express'],
  ['React', 'react.dev', 'How does the screen know it changed?', 78, 315, COLOR.sky, 'react'],
  ['TypeScript', 'typescriptlang.org/docs', 'Can we catch the bug before it runs?', 70, 340, COLOR.sun, 'typescript'],
  ['Neo4j', 'neo4j.com/docs', 'Why not keep relationships in tables?', 64, 260, COLOR.coral, 'neo4j'],
  ['PostgreSQL', 'postgresql.org/docs', 'Two people, one seat. Who gets it?', 92, 325, COLOR.paper, 'postgresql'],
  ['Redis', 'redis.io/docs', 'Why is it so fast?', 60, 240, COLOR.coral, 'redis'],
  ['Docker', 'docs.docker.com', 'But it worked on my laptop?', 82, 300, COLOR.sky, 'docker'],
  ['Kubernetes', 'kubernetes.io/docs', 'A container died. Who restarts it?', 74, 335, COLOR.mint, 'kubernetes'],
  ['Python', 'docs.python.org', 'Why does a space matter so much?', 70, 280, COLOR.sun, 'python'],
  ['Your link', 'any docs, article or PDF', 'What do you want to learn?', 80, 310, COLOR.paper],
];

export function Shelf() {
  const row = useRef<HTMLDivElement>(null);
  const touched = useRef(false);
  const [open, setOpen] = useState(0);
  const [, url, why] = BOOKS[open]!;

  // Until somebody takes a book, the shelf shows one after the other.
  useEffect(() => {
    if (calm()) return;
    let t = 0;
    return whileSeen(row.current!, (dt) => {
      if (touched.current) return;
      t += dt;
      if (t < 2.4) return;
      t = 0;
      setOpen((n) => (n + 1) % BOOKS.length);
    });
  }, []);
  const take = (i: number): void => {
    touched.current = true;
    setOpen(i);
  };

  return (
    <section className="shelf" id="shelf">
      <div className="wrap">
        <div className="shelf__head">
          <Heading>Pick the docs that scare you.</Heading>
          <p className="shelf__why" aria-live="off"><span className="shelf__url">{url}</span><b key={why}>{why}</b></p>
        </div>
        <div className="shelf__row" ref={row}>
          {BOOKS.map(([name, , , w, h, color, logo], i) => (
            <button key={name} type="button" suppressHydrationWarning className="book" aria-pressed={i === open} style={{ flexGrow: w, height: h * 0.94 }} onClick={() => take(i)} onPointerEnter={(e) => e.pointerType === 'mouse' && take(i)} onFocus={(e) => e.currentTarget.matches(':focus-visible') && take(i)}>
              <Rough draw={box(color, INK, 2.5)} boil={false} />
              {logo && <img className="book__logo" src={`/symbols/${logo}.svg`} alt="" width={26} height={26} />}
              <span>{name}</span>
            </button>
          ))}
          <Sprite name="student-read" play={[0, 0, 1, 2, 3, 4, 5, 5, 5, 0, 1, 2, 3, 4, 5, 7, 7, 7, 7]} fps={7} className="shelf__boy" label="A student sits on the shelf and turns the pages of a book" />
        </div>
      </div>
    </section>
  );
}
