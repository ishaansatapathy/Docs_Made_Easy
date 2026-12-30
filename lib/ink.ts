import { gsap } from 'gsap';

const NS = 'http://www.w3.org/2000/svg';
/** Colours on a dark board. */
export const INKS = { white: '#e9e9e5', grey: '#969692', pink: '#ff8f87', green: '#7bd992', yellow: '#ffcb61', blue: '#80bcf8', violet: '#bba5ff' } as const;
export type Ink = keyof typeof INKS;

export const make = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, into?: SVGElement): SVGElementTagNameMap[K] => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  into?.append(el);
  return el;
};

/** Takes a rough drawing apart into single strokes, in the order they are drawn. */
export function strokes(drawing: SVGGElement, into: SVGElement): SVGPathElement[] {
  return [...drawing.querySelectorAll('path')].flatMap((p) =>
    (p.getAttribute('d') ?? '').split(/(?=M)/).filter((d) => d.trim().length > 3).map((d) =>
      make('path', { d, fill: 'none', stroke: p.getAttribute('stroke') ?? '#fff', 'stroke-width': p.getAttribute('stroke-width') ?? 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, into)));
}

/** Lets strokes draw themselves, one after the other. */
export function trace(tl: gsap.core.Timeline, paths: SVGPathElement[], at: number, seconds: number): void {
  const lengths = paths.map((p) => p.getTotalLength());
  const all = lengths.reduce((a, b) => a + b, 0) || 1;
  let t = at;
  paths.forEach((p, i) => {
    const len = lengths[i]!;
    const time = (seconds * len) / all;
    p.style.strokeDasharray = `${len + 1} ${len + 1}`;
    gsap.set(p, { opacity: 0, strokeDashoffset: len });
    tl.set(p, { opacity: 1 }, t);
    tl.to(p, { strokeDashoffset: 0, duration: time, ease: 'none' }, t);
    t += time;
  });
}

/** Lets a text appear letter by letter, as if it were typed on the board. Lines are separate tspans. */
export function type(tl: gsap.core.Timeline, text: SVGTextElement, at: number, seconds: number): void {
  const rows = text.querySelector('tspan') ? [...text.querySelectorAll('tspan')] : [text];
  const full = rows.map((r) => r.textContent ?? '');
  const all = full.reduce((n, r) => n + r.length, 0);
  let now = -1;
  const typed = {
    get n(): number { return now; },
    set n(v: number) {
      const next = Math.round(v);
      if (next === now) return;
      now = next;
      let left = next;
      rows.forEach((r, i) => {
        r.textContent = full[i]!.slice(0, Math.max(0, left));
        left -= full[i]!.length;
      });
    },
  };
  typed.n = 0;
  tl.fromTo(typed, { n: 0 }, { n: all, duration: seconds, ease: 'none', immediateRender: false }, at);
}
