import { gsap } from 'gsap';
import rough from 'roughjs';
import { INKS, make, strokes, trace, type } from '../ink';
import { inBox, NEXT, picWide, read, type At, type Icon, type Item, type Lang, type Lesson, type P, type Pic, type Rect, type Timing } from './types';

/** Line icons on a field of 24 by 24. */
const ICONS: Record<Icon, string[]> = {
  user: ['M12 3.500a4.300 4.300 0 1 1 0 8.600a4.300 4.300 0 1 1 0-8.600', 'M3.500 21.500c0-4.600 3.700-7 8.500-7s8.500 2.400 8.500 7'],
  doc: ['M5 2h9l5 5v15H5z', 'M14 2v5h5', 'M8.500 12h7', 'M8.500 16.500h7'],
  db: ['M3 5.500c0-1.900 4-3.500 9-3.500s9 1.600 9 3.500s-4 3.500-9 3.500s-9-1.600-9-3.500', 'M3 5.500v13c0 1.900 4 3.500 9 3.500s9-1.600 9-3.500v-13', 'M3 12c0 1.900 4 3.500 9 3.500s9-1.600 9-3.500'],
  spark: ['M12 1.500l2.700 7.800l7.800 2.700l-7.800 2.700l-2.700 7.800l-2.700-7.800l-7.800-2.700l7.800-2.700z'],
  terminal: ['M2 4h20v16H2z', 'M6.500 9l3.500 3l-3.500 3', 'M12.500 15.500h5'],
  server: ['M3 3h18v7.500h-18z', 'M3 13.500h18v7.500h-18z', 'M7 6.700h.010', 'M7 17.200h.010', 'M11 6.700h6', 'M11 17.200h6'],
  browser: ['M2 3.500h20v17h-20z', 'M2 8.500h20', 'M5 6h.010', 'M8 6h.010'],
  cloud: ['M7 19.500a5 5 0 0 1-.600-9.950a6.500 6.500 0 0 1 12.400 1.550a4.250 4.250 0 0 1-.900 8.400z'],
  lock: ['M4.500 10.500h15v11h-15z', 'M7.500 10.500v-3.500a4.500 4.500 0 0 1 9 0v3.500', 'M12 15v2.500'],
  clock: ['M12 2.500a9.500 9.500 0 1 1 0 19a9.500 9.500 0 1 1 0-19', 'M12 7v5.300l3.700 2.200'],
  gear: ['M12 8.400a3.600 3.600 0 1 1 0 7.200a3.600 3.600 0 1 1 0-7.200', 'M12 2v3.500', 'M12 18.500v3.500', 'M2 12h3.500', 'M18.500 12h3.500', 'M4.900 4.900l2.500 2.500', 'M16.600 16.600l2.500 2.500', 'M4.900 19.100l2.500-2.500', 'M16.600 7.400l2.500-2.500'],
  folder: ['M2.500 5h7l2.500 3h9.500v12h-19z'],
  queue: ['M2 7h5v10h-5z', 'M9.500 7h5v10h-5z', 'M17 7h5v10h-5z'],
  phone: ['M6.500 2h11v20h-11z', 'M10.500 18.800h3'],
  package: ['M12 2l9 5v10l-9 5l-9-5v-10z', 'M3 7l9 5l9-5', 'M12 12v10'],
  bug: ['M8 9.500a4 4 0 0 1 8 0v6a4 4 0 0 1-8 0z', 'M8 11.500h8', 'M8 12.500l-4.500-2', 'M8 16l-4.500 2', 'M16 12.500l4.500-2', 'M16 16l4.500 2', 'M9.500 6.300l-2-2.800', 'M14.500 6.300l2-2.800'],
  chip: ['M5.500 5.500h13v13h-13z', 'M9 2v3.500', 'M15 2v3.500', 'M9 18.500v3.500', 'M15 18.500v3.500', 'M2 9h3.500', 'M2 15h3.500', 'M18.500 9h3.500', 'M18.500 15h3.500'],
};
const LINE = 1.22;
/** Air between an arrow and the thing it points at. */
const GAP = 10;

type Corners = [left: number, top: number, right: number, bottom: number];
const corners = ([x, y, w, h]: Rect): Corners => [x, y, x + w, y + h];
const cover = (all: Corners[]): Corners => [Math.min(...all.map((b) => b[0])), Math.min(...all.map((b) => b[1])), Math.max(...all.map((b) => b[2])), Math.max(...all.map((b) => b[3]))];

/** The part of the board a phone shows at least and at most, in width, and the air around what appears. */
const CLOSE = 640;
const FAR = 960;
const AIR = 26;
/** What just appeared, together with as much of what came before it as still can be read on a phone. */
function frame(boxes: Corners[], ratio: number): Corners {
  let all = boxes.at(-1)!;
  for (const b of boxes.slice(0, -1).reverse()) {
    const more = cover([all, b]);
    if (more[2] - more[0] <= FAR && (more[3] - more[1]) * ratio <= FAR) all = more;
  }
  return all;
}
/** Moves the camera only as far as needed to see the box, and never out of its part of the board. */
function follow(cam: Rect, box: Corners, zone: Rect, ratio: number): Rect {
  if (cam[0] <= box[0] && cam[1] <= box[1] && cam[0] + cam[2] >= box[2] && cam[1] + cam[3] >= box[3]) return cam;
  const w = Math.max(CLOSE, box[2] - box[0] + 2 * AIR, (box[3] - box[1] + 2 * AIR) * ratio);
  const size = [w, w / ratio] as const;
  const at = ([0, 1] as const).map((i) => {
    if (size[i] >= zone[i + 2]!) return zone[i] + (zone[i + 2]! - size[i]) / 2;
    const near = Math.min(Math.max(cam[i], box[i + 2]! + AIR - size[i]), box[i] - AIR);
    return Math.min(Math.max(near, zone[i]), zone[i] + zone[i + 2]! - size[i]);
  });
  return [at[0]!, at[1]!, ...size];
}

/** The way of an arrow: straight, or around one or two corners. */
function route(a: P, from: string, b: P, to: string): P[] {
  const flat = (s: string): boolean => s === 'r' || s === 'l';
  if (!from || !to || Math.abs(a[0] - b[0]) < 3 || Math.abs(a[1] - b[1]) < 3) return [a, b];
  if (flat(from) && flat(to)) return [a, [(a[0] + b[0]) / 2, a[1]], [(a[0] + b[0]) / 2, b[1]], b];
  if (!flat(from) && !flat(to)) return [a, [a[0], (a[1] + b[1]) / 2], [b[0], (a[1] + b[1]) / 2], b];
  return [a, flat(from) ? [b[0], a[1]] : [a[0], b[1]], b];
}
/** Points as a line with round corners. */
function bend(points: P[]): string {
  let d = `M${points[0]!.join(' ')}`;
  points.slice(1, -1).forEach((p, i) => {
    const [a, b] = [points[i]!, points[i + 2]!];
    const near = (q: P): P => {
      const far = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const r = Math.min(16, far / 2);
      return [p[0] + ((q[0] - p[0]) / far) * r, p[1] + ((q[1] - p[1]) / far) * r];
    };
    d += `L${near(a).join(' ')}Q${p.join(' ')} ${near(b).join(' ')}`;
  });
  return `${d}L${points.at(-1)!.join(' ')}`;
}
const around = ([x, y, w, h]: Rect, r: number): string => `M${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h - r}Q${x + w} ${y + h} ${x + w - r} ${y + h}H${x + r}Q${x} ${y + h} ${x} ${y + h - r}V${y + r}Q${x} ${y} ${x + r} ${y}`;

/** On a phone the whole board is too small to read: there the camera stays close and goes along with what appears. */
export const isClose = (svg: SVGSVGElement): boolean => svg.getBoundingClientRect().width < 620;

/** Builds a whole lesson as one paused timeline. The problem style looks clean and has icons, the others look drawn by hand. */
export function buildLesson(svg: SVGSVGElement, lesson: Lesson, timing: Timing[], lang: Lang): gsap.core.Timeline {
  svg.replaceChildren();
  const hand = lesson.style !== 'problem';
  const rc = rough.svg(svg);
  if (!hand) {
    const dots = make('pattern', { id: 'dots', width: 30, height: 30, patternUnits: 'userSpaceOnUse' }, make('defs', {}, svg));
    make('circle', { cx: 2, cy: 2, r: 1.5, fill: '#3a3a3e' }, dots);
    make('rect', { x: -3000, y: -3000, width: 9000, height: 9000, fill: 'url(#dots)' }, svg);
  }
  /** at: where arrows touch it. all: with its name, for a ring around it. */
  const things = new Map<string, { g: SVGGElement; at: Rect; all?: Rect; way?: SVGPathElement }>();
  /** What gets a ring later: arrows end outside of it. */
  const ringed = new Set(lesson.steps.flatMap((s) => s.draw.flatMap((d) => ('ring' in d ? [d.ring] : []))));
  const tl = gsap.timeline({ paused: true });
  let seed = 1;
  let glow: SVGRectElement | undefined;

  /** One line, by hand or clean, ready to draw itself. Two passes by hand: that is how the lines of a sketch look. k: how much bigger it is shown, so that small icons do not shake more than big boxes. */
  const lines = (d: string, color: string, into: SVGGElement, width: number, k = 1): SVGPathElement[][] => {
    if (!hand) return [[make('path', { d, fill: 'none', stroke: color, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, into)]];
    return [0, 1].map(() => strokes(rc.path(d, { seed: seed++, stroke: color, strokeWidth: width * 0.8, roughness: 1.1, bowing: 0.9, maxRandomnessOffset: 2 / k, disableMultiStroke: true, preserveVertices: true }), into));
  };
  const line = (d: string, color: string, into: SVGGElement, at: number, seconds: number, width = 3): void => lines(d, color, into, width).forEach((pass) => trace(tl, pass, at, seconds));

  const words = (g: SVGGElement, text: string, [x, y]: P, size: number, color: string, mid: boolean, code = false): SVGTextElement => {
    const rows = text.split('\n');
    const el = make('text', { y, fill: color, 'font-size': size, class: code ? 'ink-code' : hand ? 'ink-hand' : 'ink-clean', ...(mid ? { 'text-anchor': 'middle' } : {}) }, g);
    rows.forEach((row, i) => (make('tspan', { x, y: y + i * size * LINE }, el).textContent = row));
    return el;
  };
  const place = (at: At): [P, string] => {
    if (typeof at[0] === 'number') return [at as P, ''];
    const [id, side, shift = 0] = at as [string, 't' | 'r' | 'b' | 'l', number?];
    const [x, y, w, h] = things.get(id)!.at;
    return [side === 'r' ? [x + w + GAP, y + h / 2 + shift] : side === 'l' ? [x - GAP, y + h / 2 + shift] : side === 't' ? [x + w / 2 + shift, y - GAP] : [x + w / 2 + shift, y + h + GAP], side];
  };

  /** A logo is simply there, with a small jump. The lines of an icon draw themselves. Gives back the seconds. */
  const picture = (g: SVGGElement, pic: Pic, [x, y, w, h]: Rect, color: string, at: number, hurry: number): number => {
    if ('logo' in pic) {
      const el = make('image', { href: `/symbols/${pic.logo}.svg`, x, y, width: w, height: h }, g);
      tl.fromTo(el, { opacity: 0, scale: 0.55, transformOrigin: '50% 50%' }, { opacity: 1, scale: 1, duration: 0.36 * hurry, ease: 'back.out(1.8)' }, at);
      return 0.3 * hurry;
    }
    const k = Math.min(w, h) / 24;
    const inner = make('g', { transform: `translate(${x + w / 2 - 12 * k} ${y + h / 2 - 12 * k}) scale(${k})` }, g);
    const seconds = 0.45 * hurry;
    trace(tl, ('icon' in pic ? ICONS[pic.icon] : pic.lines).flatMap((p) => lines(p, color, inner, 3 / k, k).flat()), at, seconds);
    return seconds;
  };

  /** Puts one thing on the board and gives back how long it takes and what it covers. */
  const put = (d: Item, at: number, hurry: number): { seconds: number; box?: Rect } => {
    const color = INKS[d.ink ?? 'white'];
    const g = make('g', {}, svg);
    const keep = (box: Rect, more: { way?: SVGPathElement; all?: Rect } = {}): void => void (d.id && things.set(d.id, { g, at: box, ...more }));
    const typing = (text: string): number => (d.for ?? Math.min(1.25, 0.16 + text.length * 0.028)) * hurry;
    if ('box' in d) {
      const [x, y, w, h] = d.box;
      const seconds = Math.min(0.5, 0.22 + (w + h) * 0.0007) * hurry;
      const r = d.round ?? Math.min(20, h * 0.24);
      if (d.fill) tl.fromTo(make('path', { d: around(d.box, r), fill: INKS[d.fill], 'fill-opacity': 0.22 }, g), { opacity: 0 }, { opacity: 1, duration: 0.25 }, at + seconds * 0.7);
      line(around(d.box, r), color, g, at, seconds);
      keep(d.box);
      if (!d.text) return { seconds, box: d.box };
      const size = d.size ?? 34;
      const rows = d.text.split('\n').length;
      const base = y + h / 2 + size * (0.34 - ((rows - 1) * LINE) / 2);
      const p = d.pic && !d.code ? inBox(d.pic, size, rows) : undefined;
      let from = at + seconds * 0.8;
      if (d.pic && p) from += picture(g, d.pic, [x + 28, y + (h - p.h) / 2, p.w, p.h], color, from, hurry) * 0.7;
      const text = d.code ? words(g, d.text, [x + 26, base], size, color, false, true) : words(g, d.text, [x + w / 2 + (p ? (p.w + NEXT) / 2 : 0), base], size, color, true);
      // The language of a piece of code, in its corner.
      if (d.pic && d.code) picture(g, d.pic, [x + w - 16 - picWide(d.pic, 40), y + 14, picWide(d.pic, 40), 40], INKS.grey, from, hurry);
      const more = typing(d.text);
      type(tl, text, from, more);
      return { seconds: from - at + more, box: d.box };
    }
    if ('icon' in d || 'lines' in d || 'logo' in d) {
      const { size = 96, at: [cx, cy], text, letters = 29, level } = d;
      const w = picWide(d, size);
      const box: Rect = [cx - w / 2, cy - size / 2, w, size];
      const seconds = picture(g, d, box, color, at, hurry);
      if (!text) {
        keep(box);
        return { seconds, box };
      }
      const el = words(g, text, [cx, cy + size / 2 + 12 + letters * 0.86], letters, color, true);
      // Measured before it is typed: until then the text is empty.
      const b = el.getBBox();
      const left = Math.min(box[0], b.x);
      const all: Rect = [left, box[1], Math.max(box[0] + w, b.x + b.width) - left, Math.max(size + 44, b.y + b.height - box[1])];
      keep(!level ? [box[0], box[1], w, size + 44] : d.id && ringed.has(d.id) ? [all[0], box[1], all[2], size] : box, { all });
      const more = typing(text);
      type(tl, el, at + seconds * 0.7, more);
      return { seconds: seconds * 0.7 + more, box: all };
    }
    if ('text' in d && 'at' in d) {
      const el = words(g, d.text, d.at, d.size ?? 32, color, !!d.mid, d.code);
      const b = el.getBBox();
      const box: Rect = [b.x, b.y, b.width, b.height];
      keep(box);
      const seconds = typing(d.text);
      type(tl, el, at, seconds);
      return { seconds, box };
    }
    if ('arrow' in d) {
      const [[a, from], [b, to]] = [place(d.arrow[0]), place(d.arrow[1])];
      const points = d.via ? [a, ...d.via, b] : route(a, from, b, to);
      const path = bend(points);
      const way = make('path', { d: path, fill: 'none' }, g);
      const seconds = (d.for ?? Math.min(0.6, 0.18 + way.getTotalLength() * 0.0007)) * hurry;
      const before = points.at(-2)!;
      const back = Math.atan2(before[1] - b[1], before[0] - b[0]);
      const tip = (turn: number): string => `${b[0] + Math.cos(back + turn) * 19} ${b[1] + Math.sin(back + turn) * 19}`;
      if (d.dash) {
        const soft = make('path', { d: path, fill: 'none', stroke: color, 'stroke-width': 3, 'stroke-dasharray': '4 11', 'stroke-linecap': 'round' }, g);
        tl.fromTo(soft, { opacity: 0 }, { opacity: 1, duration: seconds }, at);
      } else line(path, color, g, at, seconds);
      line(`M${tip(0.48)}L${b.join(' ')}L${tip(-0.48)}`, color, g, at + seconds, 0.12 * hurry);
      const xs = points.map((p) => p[0]);
      const ys = points.map((p) => p[1]);
      const box: Rect = [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
      keep(box, { way });
      if (!d.text) return { seconds: seconds + 0.1, box };
      // The words stand over the longest part of the way, or to the right of it if that part goes up or down.
      let best = 0;
      points.slice(1).forEach((p, i) => {
        const far = (k: number): number => Math.hypot(points[k + 1]![0] - points[k]![0], points[k + 1]![1] - points[k]![1]);
        if (far(i) > far(best)) best = i;
      });
      const [p, q] = [points[best]!, points[best + 1]!];
      const level = Math.abs(p[1] - q[1]) < Math.abs(p[0] - q[0]);
      const text = words(g, d.text, level ? [(p[0] + q[0]) / 2, p[1] - 14] : [p[0] + 16, (p[1] + q[1]) / 2 + 9], 28, color, level);
      const t = text.getBBox();
      const more = typing(d.text);
      type(tl, text, at + seconds * 0.6, more);
      const all = cover([corners(box), [t.x, t.y, t.x + t.width, t.y + t.height]]);
      return { seconds: seconds * 0.6 + more, box: [all[0], all[1], all[2] - all[0], all[3] - all[1]] };
    }
    if ('draw' in d) {
      const inner = make('g', { transform: `translate(${d.at.join(' ')})` }, g);
      const seconds = (d.for ?? 0.5) * hurry;
      if (d.fill) tl.fromTo(make('path', { d: d.draw, fill: INKS[d.fill], 'fill-opacity': 0.22 }, inner), { opacity: 0 }, { opacity: 1, duration: 0.25 }, at + seconds * 0.7);
      line(d.draw, color, inner, at, seconds);
      const b = inner.getBBox();
      const box: Rect = [b.x + d.at[0], b.y + d.at[1], b.width, b.height];
      keep(box);
      return { seconds, box };
    }
    if ('ring' in d || 'cross' in d) {
      const it = things.get('ring' in d ? d.ring : d.cross)!;
      const [x, y, w, h] = ('ring' in d && it.all) || it.at;
      if ('ring' in d) line(around([x - 12, y - 12, w + 24, h + 24], 26), color, g, at, 0.45 * hurry, 4.5);
      else {
        const [cx, cy, s] = [x + w / 2, y + h / 2, 24];
        line(`M${cx - s} ${cy - s}L${cx + s} ${cy + s}`, color, g, at, 0.14, 6);
        line(`M${cx + s} ${cy - s}L${cx - s} ${cy + s}`, color, g, at + 0.15, 0.14, 6);
      }
      keep([x, y, w, h]);
      return { seconds: 0.4 * hurry, box: [x - 12, y - 12, w + 24, h + 24] };
    }
    if ('glow' in d) {
      const [x, y, w, h] = d.glow;
      const bar = make('rect', { x, y, width: w, height: h, rx: 6, fill: INKS[d.ink ?? 'yellow'], opacity: 0.2 }, g);
      // Only one part of the same code is lit at a time.
      if (glow) tl.to(glow, { opacity: 0, duration: 0.25 }, at);
      tl.fromTo(bar, { attr: { width: 0 } }, { attr: { width: w }, duration: 0.35, ease: 'power1.out' }, at);
      glow = bar;
      keep(d.glow);
      return { seconds: 0.35, box: d.glow };
    }
    if ('run' in d) {
      const dot = make('circle', { r: 11, fill: INKS[d.ink ?? 'yellow'], opacity: 0 }, g);
      let t = at;
      let last: DOMPoint | undefined;
      tl.set(dot, { opacity: 1 }, t);
      for (const id of d.run) {
        const way = things.get(id)!.way!;
        const long = way.getTotalLength();
        const [a, b] = [way.getPointAtLength(0), way.getPointAtLength(long)];
        if (last) {
          tl.fromTo(dot, { attr: { cx: last.x, cy: last.y } }, { attr: { cx: a.x, cy: a.y }, duration: 0.16, ease: 'none', immediateRender: false }, t);
          t += 0.16;
        } else gsap.set(dot, { attr: { cx: a.x, cy: a.y } });
        let done = 0;
        const go = {
          get p(): number { return done; },
          set p(v: number) {
            done = v;
            const q = way.getPointAtLength(v * long);
            dot.setAttribute('cx', String(q.x));
            dot.setAttribute('cy', String(q.y));
          },
        };
        const seconds = Math.min(0.75, 0.25 + long * 0.0011);
        tl.fromTo(go, { p: 0 }, { p: 1, duration: seconds, ease: 'sine.inOut', immediateRender: false }, t);
        t += seconds;
        last = b;
      }
      tl.to(dot, { opacity: 0, duration: 0.2 }, t);
      return { seconds: 0 };
    }
    tl.to(d.dim.map((id) => things.get(id)!.g), { opacity: d.to, duration: 0.3 }, at);
    return { seconds: 0 };
  };

  const screen = svg.getBoundingClientRect();
  const ratio = screen.width / screen.height;
  const close = isClose(svg);
  let cam: Rect = close ? [0, 0, 0, 0] : lesson.steps[0]!.view;
  const look = (view: Rect, at: number, seconds: number): void => {
    if (view.join() === cam.join()) return;
    if (at <= 0) svg.setAttribute('viewBox', view.join(' '));
    else tl.to(svg, { attr: { viewBox: view.join(' ') }, duration: seconds, ease: 'power2.inOut' }, at);
    cam = view;
  };
  svg.setAttribute('viewBox', lesson.steps[0]!.view.join(' '));

  // One thing appears after the other. What comes late hurries, so that the board keeps up with the voice.
  let free = 0;
  lesson.steps.forEach((step, i) => {
    const time = timing[i]!;
    const { marks } = read(lang === 'en' ? step.say.en : step.say.hi[0]);
    const begin = Math.max(time.start - 0.35, 0);
    if (!close) look(step.view, begin, 0.95);
    let wanted = time.start;
    const [vx, vy, vw, vh] = step.view;
    const seen: Corners[] = [];
    step.draw.forEach((d, k) => {
      if (close && d.side) return;
      if (d.on) {
        const word = marks[d.on];
        if (word === undefined) throw new Error(`${lesson.doc} ${lesson.style} ${lang} ${step.name}: no {${d.on}} in the text`);
        wanted = (time.words[word] ?? time.start) - 0.12;
      }
      const at = Math.max(wanted, free, 0.02);
      const { seconds, box } = put(d, at, at - wanted > 0.45 ? 0.62 : 1);
      if (seconds) free = at + seconds + 0.03;
      // Some things happen in another part of the board. The camera stays with this one.
      if (!close || !box || box[0] < vx || box[0] > vx + vw || box[1] < vy || box[1] > vy + vh) return;
      seen.push(corners(box));
      look(follow(cam, frame(seen, ratio), step.view, ratio), k ? Math.max(at - 0.3, 0) : begin, 0.5);
    });
  });
  const last = Math.max(timing.at(-1)!.end - 0.4, free + 0.3);
  look((!close && lesson.end) || lesson.steps.at(-1)!.view, last, 1.5);
  tl.set({}, {}, last + 3);
  return tl;
}
