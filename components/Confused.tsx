'use client';
import { useRef } from 'react';
import { DEEP, drawBook, print, project, type View } from '@/lib/book';
import { calm, scroll, useMotion, whileSeen } from '@/lib/motion';
import { sheet, type SpriteName } from './Sprite';

const TITLES = ['Ownership', 'Lifetimes', 'Event loop', 'Closures', 'Pin<T>', 'Hoisting', 'Traits', 'Async', 'Middleware', 'Generics', 'Channels', 'Cypher', 'Promises', 'Mutex', 'Hydration', 'Indexes'];
const WORDS = ['lifetime?', 'closure?', 'mutex?', 'hoisting?', 'idempotent?', 'monad?', 'hydration?', 'thunk?', 'currying?', 'deadlock?'];
const COLORS = ['#f2766b', '#f3c24f', '#8fb8de', '#9ccfb1', '#ffffff'];
const COVER = '#f2766b';
/** The order of the drawings. The same number again holds a pose. */
const ACTS = {
  read: [0, 0, 1, 2, 3, 4, 5, 5, 0, 1, 2, 3, 4, 5, 6, 6, 6, 6, 7, 7, 7],
  girl: [0, 0, 0, 1, 1, 2, 2, 2, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 6, 7, 7],
  dev: [0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 4, 4, 5, 5, 5, 6, 6, 6, 6, 7, 7],
};

interface Bit { kind: 'paper' | 'word' | 'mark'; x: number; y: number; vx: number; vy: number; spin: number; age: number; life: number; size: number; color: string; text: string }

const ramp = (x: number, a: number, b: number): number => Math.min(1, Math.max(0, (x - a) / (b - a)));

export function Confused() {
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const title = useRef<HTMLHeadingElement>(null);

  useMotion(root, (el) => {
    const c = canvas.current!;
    const ctx = c.getContext('2d')!;
    const copy = title.current!.parentElement!;
    const font = `${getComputedStyle(title.current!).fontFamily}`;
    const sides = TITLES.map((t, i) => print(t, i + 1));
    const pictures = new Map<SpriteName, HTMLImageElement>();
    const load = (name: SpriteName): HTMLImageElement => {
      let img = pictures.get(name);
      if (!img) {
        img = new Image();
        img.src = sheet(name).src;
        if (calm()) img.onload = () => paint(0);
        pictures.set(name, img);
      }
      return img;
    };

    let w = 0;
    let h = 0;
    const size = (): void => {
      const k = Math.min(2, devicePixelRatio);
      w = c.clientWidth;
      h = c.clientHeight;
      c.width = w * k;
      c.height = h * k;
      ctx.setTransform(k, 0, 0, k, 0, 0);
    };
    size();
    const ro = new ResizeObserver(() => {
      size();
      paint(0);
    });
    ro.observe(c);

    const bits: Bit[] = [];
    let turned = 4.2;
    let time = 0;
    let due = 0;
    let marks = 0;

    /** Puts a figure on the ground at x, y of the book and gives back where its head is. */
    const stand = (view: View, name: SpriteName, frame: number, x: number, y: number, tall: number): [number, number] => {
      const f = sheet(name);
      const [px, py, k] = project(view, x, y, -0.13);
      const high = tall * view.s * k;
      const wide = (high * f.w) / f.h;
      const img = load(name);
      if (img.complete && img.naturalWidth) ctx.drawImage(img, frame * f.w, 0, f.w, f.h, px - wide * f.hold, py - high, wide, high);
      return [px, py - high];
    };

    function paint(dt: number): void {
      if (!w || !h) return;
      const box = el.getBoundingClientRect();
      const p = ramp(-box.top, 0, box.height - innerHeight);
      const chaos = calm() ? 0.8 : ramp(p, 0.05, 0.75);
      const small = w < 760;
      const view: View = small ? { cx: w * 0.5, cy: h * 0.66, s: w * 0.43 } : { cx: w * 0.67, cy: h * 0.69, s: Math.min(w * 0.215, h * 0.5) };
      const rush = Math.min(3.6, Math.abs(scroll.speed) / 850);
      time += dt;
      turned += dt * (0.34 + chaos * 0.75 + rush);
      const take = Math.floor(time * 6) % 3;
      const act = (list: number[], fps: number): number => list[Math.floor(time * fps) % list.length]!;
      ctx.clearRect(0, 0, w, h);
      const text = { right: copy.offsetLeft + copy.offsetWidth, bottom: copy.offsetTop + copy.offsetHeight };

      const heads = [
        [0, 0],
        [0, 0],
        [0, 0],
      ] as [number, number][];
      drawBook(ctx, view, turned, sides, font, COVER, take);
      heads[1] = stand(view, 'girl-confused', act(ACTS.girl, 4), small ? -0.68 : -1.36, small ? -0.46 : 0.1, small ? 0.88 : 0.84);
      heads[2] = stand(view, 'dev-confused', act(ACTS.dev, 4), small ? 0.7 : 1.22, small ? -0.46 : 0.36, small ? 0.88 : 0.88);
      heads[0] = stand(view, 'student-read', act(ACTS.read, 7), small ? 0 : -1.78, small ? -0.7 : -0.32, small ? 0.66 : 0.62);

      // Pages, words and question marks leave the book. The more is read, the worse it gets.
      const add = (kind: Bit['kind'], x: number, y: number, push: number): void => {
        const i = marks++;
        const side = i % 2 ? 1 : -1;
        bits.push({
          kind, x, y, age: 0, life: kind === 'mark' ? 1.7 : 3, color: COLORS[i % COLORS.length]!, text: WORDS[i % WORDS.length]!,
          vx: side * view.s * push * (0.25 + Math.random() * 0.75), vy: -view.s * (kind === 'mark' ? 0.24 : 0.75 + Math.random() * 0.5),
          spin: side * (0.3 + Math.random() * 0.7), size: view.s * (kind === 'paper' ? 0.2 + Math.random() * 0.17 : kind === 'word' ? 0.1 : 0.2 + Math.random() * 0.14),
        });
      };
      due += dt * (0.7 + chaos * 5 + rush * 2);
      while (due > 1) {
        due--;
        if (bits.length > 46) continue;
        const n = marks % 5;
        const [sx, sy] = project(view, (Math.random() - 0.5) * 0.9, DEEP * Math.random(), 0.35);
        if (n < 2) add('paper', sx, sy, 0.95);
        else if (n === 2) add('word', sx, sy, 0.85);
        else {
          const [hx, hy] = heads[marks % 3]!;
          add('mark', hx + (Math.random() - 0.5) * view.s * 0.36, hy + view.s * 0.02, 0.1);
        }
      }
      for (let i = bits.length - 1; i >= 0; i--) {
        const b = bits[i]!;
        b.age += dt;
        if (b.age > b.life) { bits.splice(i, 1); continue; }
        const x = b.x + b.vx * b.age;
        const y = b.y + b.vy * b.age + (b.kind === 'mark' ? 0 : view.s * 0.1 * b.age ** 2);
        // Nothing flies over the text.
        if (y - b.size < text.bottom && x - b.size * 0.7 < text.right) b.life = Math.min(b.life, b.age + 0.22);
        const grown = Math.min(1, b.age * 5) * (1 + (b.kind === 'mark' ? 0 : b.age * 0.22));
        const gone = ramp(b.age, b.life - 0.22, b.life);
        const s = b.size * grown * (1 - gone);
        ctx.save();
        ctx.translate(x, y);
        if (b.kind === 'paper') {
          const f = sheet('paper-tumble');
          const img = load('paper-tumble');
          ctx.rotate(b.spin * b.age * 0.8);
          if (img.complete && img.naturalWidth) ctx.drawImage(img, (Math.floor(b.age * 9 + i) % f.n) * f.w, 0, f.w, f.h, -s / 2, -s / 2, s, (s * f.h) / f.w);
        } else {
          ctx.rotate(b.spin * 0.25 + Math.sin(Math.floor(time * 6) * 2 + i) * 0.07);
          ctx.font = `800 ${Math.max(1, s)}px ${font}`;
          ctx.textAlign = 'center';
          ctx.lineJoin = 'round';
          const word = b.kind === 'word' ? b.text : '?';
          ctx.strokeStyle = '#141414';
          ctx.lineWidth = b.kind === 'word' ? s * 0.12 : s * 0.13;
          if (b.kind === 'word') ctx.strokeStyle = '#ffffff';
          ctx.strokeText(word, 0, 0);
          ctx.fillStyle = b.kind === 'word' ? '#141414' : b.color;
          ctx.fillText(word, 0, 0);
        }
        ctx.restore();
      }
    }

    if (calm()) {
      for (let i = 0; i < 26; i++) paint(0.09);
      return () => ro.disconnect();
    }
    let twitch = 0;
    const stop = whileSeen(el, (dt) => {
      paint(dt);
      // The headline shakes on twos, and more the further we are.
      twitch += dt;
      if (twitch < 0.17) return;
      twitch = 0;
      const box = el.getBoundingClientRect();
      const mess = 0.25 + 0.75 * ramp(-box.top, 0, (box.height - innerHeight) * 0.7);
      title.current!.style.setProperty('--bnce', String(Math.round((Math.random() * 60 + 40) * mess * (Math.random() < 0.5 ? -1 : 1))));
      title.current!.style.setProperty('--infm', String(Math.round(100 * mess)));
    });
    return () => {
      stop();
      ro.disconnect();
    };
  });

  return (
    <section className="confused" ref={root} aria-labelledby="confused-title">
      <div className="confused__stage">
        <div className="confused__copy">
          <h2 id="confused-title" ref={title} className="display"><span>Docs open.</span> <span>Brain closed.</span></h2>
          <p className="lede">Every page has a new word. Every word opens a new tab. By evening you have forty tabs, and you are still on page one.</p>
        </div>
        <canvas ref={canvas} role="img" aria-label="The pages of a huge open book turn by themselves. Three confused students look at it, question marks fly over their heads." />
      </div>
    </section>
  );
}
