// Gives everything on the board its place. The writer says "App → Server", this file knows where that is, so nothing overlaps.
import { inBox, NEXT, picWide, type Item, type Lesson, type P, type Pic, type Rect, type Step, type Style } from '../lib/class/types';
import type { Ink } from '../lib/ink';
import { untag, wordsOf, type Op, type Talk } from './talk';
import { LINE, UP, wide, wrap, type Face } from './widths';

/** The normal size of a board, and the space at its top for the title. */
const W = 1200;
const H = 600;
export const TOP = 118;
const EDGE = 44;
/** A picture on the board, and the space between it and its name. */
const PIC = 92;
const UNDER = 12;
/** The number of this way to draw. A saved lesson with another one is drawn again when somebody opens it. */
export const LOOK = 4;

interface Note { key: string; rows: string[]; size: number; w: number; h: number; ink: Ink }
interface Thing {
  id: string;
  kind: 'box' | 'pic' | 'code' | 'list';
  rows: string[];
  size: number;
  /** The thing itself, without its notes. */
  w: number;
  h: number;
  /** Arrows touch its sides only this far down: the name under a picture stays free. */
  touch: number;
  pic?: Pic;
  notes: Note[];
  /** Lines that come one by one: the points of a list. */
  items?: { key: string; rows: string[]; ink?: Ink }[];
  first?: number;
  x: number;
  y: number;
}
interface Edge { key: string; from: string; to: string; label: string[]; dashed: boolean }
interface Label { key: string; rows: string[]; at: P; mid: boolean; size: number }
type End = [id: string, side: 't' | 'r' | 'b' | 'l', shift: number];
interface Way { key: string; from: End; to: End; via?: P[]; points: P[] }
interface Placed { things: Map<string, Thing>; ways: Map<string, Way>; labels: Map<string, Label>; w: number; h: number }
interface Look { face: Face; box: number; note: number; label: number }

const looks = (style: Style, small = 1): Look => (style !== 'problem' ? { face: 'hand', box: 34 * small, note: 28 * small, label: 27 * small } : { face: 'clean', box: 31 * small, note: 26 * small, label: 25 * small });
const block = (rows: string[], size: number, face: Face): { w: number; h: number } => ({ w: Math.max(...rows.map((r) => wide(r, size, face))), h: rows.length * size * LINE });

/** The height at which arrows meet a thing, from its top. */
const mid = (t: Thing): number => t.touch / 2;

/** A box with its words, a picture with its name, a piece of code or a list. */
function makeThing(op: Op, id: string, look: Look, style: Style, pic?: Pic, code?: Code): Thing {
  const base = { id, notes: [], x: 0, y: 0, ...(pic ? { pic } : {}) };
  if (code) {
    const longest = Math.max(18, ...code.rows.map((r) => r.length));
    const size = Math.max(17, Math.min(26, Math.floor(1010 / (longest * 0.55)), Math.floor(430 / (code.rows.length * LINE))));
    const { w, h } = block(code.rows, size, 'code');
    // The logo of the language stands in the corner, next to the first lines.
    const beside = pic ? Math.max(...code.rows.slice(0, 2).map((r) => wide(r, size, 'code'))) + 62 : 0;
    return { ...base, kind: 'code', rows: code.rows, size, w: Math.max(w, 220, beside) + 56, h: h + 40, touch: h + 40, first: code.first };
  }
  const rows = wrap(op.text ?? op.id ?? '', look.box * 8.4, look.box, look.face);
  const { w, h } = block(rows, look.box, look.face);
  if (pic && style === 'problem') return { ...base, kind: 'pic', rows, size: look.box * 0.94, w: Math.max(picWide(pic, PIC), w * 0.94), h: PIC + UNDER + h * 0.94, touch: PIC };
  const p = pic ? inBox(pic, look.box, rows.length) : { w: -NEXT, h: 0 };
  const high = Math.max(80, h + 42, p.h + 26);
  return { ...base, kind: 'box', rows, size: look.box, w: Math.max(118, w + 56 + p.w + NEXT), h: high, touch: high };
}

/** Everything that is connected, from left to right. */
function flow(things: Thing[], edges: Edge[], look: Look): Placed {
  const at = new Map(things.map((t, i) => [t.id, i]));
  // An arrow that leads back to where one came from does not decide the order.
  const next = new Map<string, string[]>(things.map((t) => [t.id, []]));
  const reach = (a: string, b: string, seen = new Set<string>()): boolean => a === b || (!seen.has(a) && !!seen.add(a) && next.get(a)!.some((n) => reach(n, b, seen)));
  const pairs = new Set(edges.map((e) => `${e.from}>${e.to}`));
  const back = new Set<Edge>();
  const twin = new Set<Edge>();
  for (const e of edges) {
    if (e.from === e.to) back.add(e);
    else if (reach(e.to, e.from)) (pairs.has(`${e.to}>${e.from}`) && next.get(e.to)!.includes(e.from) ? twin : back).add(e);
    else next.get(e.from)!.push(e.to);
  }
  const forward = edges.filter((e) => !back.has(e) && !twin.has(e));
  const layer = new Map<string, number>();
  const deep = (id: string): number => {
    const known = layer.get(id);
    if (known !== undefined) return known;
    const l = Math.max(0, ...forward.filter((e) => e.to === id).map((e) => deep(e.from) + 1));
    layer.set(id, l);
    return l;
  };
  things.forEach((t) => deep(t.id));
  // What only leads into something late stands right before it, not far away at the left.
  for (const t of [...things].reverse()) {
    const out = forward.filter((e) => e.from === t.id);
    if (out.length && !forward.some((e) => e.to === t.id)) layer.set(t.id, Math.max(0, Math.min(...out.map((e) => layer.get(e.to)!)) - 1));
  }

  /** What stands in the columns: things, and free lanes for arrows that pass by. */
  interface Cell { key: string; thing?: Thing; up: number; down: number; w: number; mid: number }
  const columns: Cell[][] = Array.from({ length: Math.max(...layer.values()) + 1 }, () => []);
  const cells = new Map<string, Cell>();
  const put = (key: string, l: number, c: Omit<Cell, 'key' | 'mid'>): void => {
    const cell = { key, mid: 0, ...c };
    cells.set(key, cell);
    columns[l]!.push(cell);
  };
  const noteSize = (t: Thing): { w: number; h: number } => ({ w: Math.max(0, ...t.notes.map((n) => n.w)), h: t.notes.reduce((n, x) => n + x.h + 8, 0) });
  for (const t of things) {
    const n = noteSize(t);
    put(t.id, layer.get(t.id)!, { thing: t, w: Math.max(t.w, n.w), up: mid(t), down: t.h - mid(t) + (n.h ? n.h + 8 : 0) });
  }
  const chains = new Map<Edge, string[]>();
  for (const e of forward) {
    const [a, b] = [layer.get(e.from)!, layer.get(e.to)!];
    const via: string[] = [];
    for (let l = a + 1; l < b; l++) {
      put(`${e.key}@${l}`, l, { w: 0, up: e.label.length ? 10 + e.label.length * look.label * LINE : 14, down: 14 });
      via.push(`${e.key}@${l}`);
    }
    chains.set(e, [e.from, ...via, e.to]);
  }
  const links = [...chains.values()].flatMap((c) => c.slice(1).map((k, i) => [c[i]!, k] as const));
  // Neighbours stand next to each other: every column is sorted by the middle of what it is connected to.
  const order = (cell: Cell): number => columns.find((c) => c.includes(cell))!.indexOf(cell);
  for (let round = 0; round < 6; round++) {
    const list = round % 2 ? [...columns].reverse() : columns;
    for (const column of list) {
      const wish = new Map(column.map((c) => {
        const near = links.flatMap(([a, b]) => (round % 2 ? (a === c.key ? [cells.get(b)!] : []) : b === c.key ? [cells.get(a)!] : []));
        return [c, near.length ? near.reduce((n, x) => n + order(x), 0) / near.length : order(c)];
      }));
      column.sort((a, b) => wish.get(a)! - wish.get(b)! || (at.get(a.key) ?? 99) - (at.get(b.key) ?? 99));
    }
  }
  // Heights: as close as possible to the middle of the neighbours, without touching.
  const gapY = 34;
  const settle = (column: Cell[], wish: (c: Cell) => number): void => {
    column.forEach((c) => (c.mid = wish(c)));
    for (let k = 0; k < 40; k++) {
      let moved = false;
      for (let i = 1; i < column.length; i++) {
        const [a, b] = [column[i - 1]!, column[i]!];
        const lack = a.mid + a.down + gapY + b.up - b.mid;
        if (lack > 0.5) {
          a.mid -= lack / 2;
          b.mid += lack / 2;
          moved = true;
        }
      }
      if (!moved) break;
    }
  };
  for (let round = 0; round < 8; round++) {
    for (const column of round % 2 ? [...columns].reverse() : columns) {
      settle(column, (c) => {
        const near = links.flatMap(([a, b]) => (a === c.key ? [cells.get(b)!] : b === c.key ? [cells.get(a)!] : []));
        return near.length ? near.reduce((n, x) => n + x.mid, 0) / near.length : c.mid;
      });
    }
  }
  // Things in one line stay exactly in one line, so that their arrow is straight.
  for (const column of columns) for (const c of column) {
    const near = links.filter(([, b]) => b === c.key).map(([a]) => cells.get(a)!);
    if (near.length === 1 && column.length === 1 && Math.abs(near[0]!.mid - c.mid) < 24) c.mid = near[0]!.mid;
  }

  // Widths: between two columns there is room for the words on the arrows.
  const labelW = (rows: string[]): number => (rows.length ? Math.max(...rows.map((r) => wide(r, look.label, look.face))) : 0);
  const xs: number[] = [];
  let x = 0;
  columns.forEach((column, l) => {
    const w = Math.max(...column.map((c) => c.w));
    xs.push(x + w / 2);
    let gap = 74;
    for (const e of [...forward, ...twin]) {
      const [a, b] = [layer.get(e.from)!, layer.get(e.to)!].sort((p, q) => p - q) as [number, number];
      if (l < a || l >= b) continue;
      const level = Math.abs(cells.get(e.from)!.mid - cells.get(e.to)!.mid) < 4;
      if (b - a === 1) gap = Math.max(gap, labelW(e.label) + (level ? 52 : 84));
    }
    for (const c of column) if (c.thing?.kind === 'code') gap = Math.max(gap, 90);
    x += w + gap;
  });
  const placed: Placed = { things: new Map(), ways: new Map(), labels: new Map(), w: 0, h: 0 };
  for (const t of things) {
    const c = cells.get(t.id)!;
    t.x = xs[layer.get(t.id)!]! - t.w / 2;
    t.y = c.mid - mid(t);
    placed.things.set(t.id, t);
  }

  // Several arrows on one side share it.
  const sideOf = new Map<string, Edge[]>();
  const touch = (id: string, side: string, e: Edge): void => void (sideOf.get(`${id}${side}`) ?? sideOf.set(`${id}${side}`, []).get(`${id}${side}`)!).push(e);
  for (const e of forward) {
    touch(e.from, 'r', e);
    touch(e.to, 'l', e);
  }
  const midOf = (e: Edge, end: 'from' | 'to'): number => {
    const chain = chains.get(e)!;
    return cells.get(end === 'from' ? chain[1]! : chain.at(-2)!)!.mid;
  };
  const shift = (id: string, side: 'r' | 'l', e: Edge): number => {
    const list = [...sideOf.get(`${id}${side}`)!].sort((a, b) => midOf(a, side === 'r' ? 'from' : 'to') - midOf(b, side === 'r' ? 'from' : 'to'));
    const pair = [...twin].some((t) => (t.from === e.to && t.to === e.from) || (t.from === id || t.to === id) && list.length === 1 && (t.from === e.to || t.to === e.to) && (t.from === e.from || t.to === e.from));
    if (pair && list.length === 1) return -Math.min(30, placed.things.get(id)!.touch / 4 + 4);
    if (list.length < 2) return 0;
    const room = Math.min(30, (placed.things.get(id)!.touch - 30) / (list.length - 1));
    return (list.indexOf(e) - (list.length - 1) / 2) * room;
  };
  const GAP = 10;
  const label = (e: Edge, at: P, mid = true): void => {
    if (e.label.length) placed.labels.set(e.key, { key: e.key, rows: e.label, at, mid, size: look.label });
  };
  /** The words stand right above a line that runs from x1 to x2. */
  const over = (e: Edge, x1: number, x2: number, y: number): void => label(e, [(x1 + x2) / 2, y - 12 - (e.label.length - 1) * look.label * LINE]);
  for (const e of forward) {
    const chain = chains.get(e)!;
    const [a, b] = [placed.things.get(e.from)!, placed.things.get(e.to)!];
    let [sa, sb] = [shift(e.from, 'r', e), shift(e.to, 'l', e)];
    const [ax, bx] = [a.x + a.w + GAP, b.x - GAP];
    // A small step in a line looks like a mistake, so both ends move to one height.
    if (chain.length === 2 && Math.abs(a.y + mid(a) + sa - (b.y + mid(b) + sb)) < 26) {
      const y = Math.min(Math.max((a.y + mid(a) + sa + b.y + mid(b) + sb) / 2, Math.max(a.y, b.y) + 14), Math.min(a.y + a.touch, b.y + b.touch) - 14);
      [sa, sb] = [y - a.y - mid(a), y - b.y - mid(b)];
    }
    const [ay, by] = [a.y + mid(a) + sa, b.y + mid(b) + sb];
    const way = (via: P[]): void => void placed.ways.set(e.key, { key: e.key, from: [e.from, 'r', sa], to: [e.to, 'l', sb], ...(via.length ? { via } : {}), points: [[ax, ay], ...via, [bx, by]] });
    if (chain.length === 2) {
      if (Math.abs(ay - by) < 1) {
        way([]);
        over(e, ax, bx, ay);
        continue;
      }
      // Many arrows out of one thing turn near it, many arrows into one thing turn near that one.
      const out = sideOf.get(`${e.from}r`)!.length >= sideOf.get(`${e.to}l`)!.length;
      const [left, right] = [xs[layer.get(e.from)!]! + Math.max(...columns[layer.get(e.from)!]!.map((c) => c.w)) / 2, xs[layer.get(e.to)!]! - Math.max(...columns[layer.get(e.to)!]!.map((c) => c.w)) / 2];
      const turn = out ? Math.max(ax + 18, left + 28) : Math.min(bx - 22, right - 34);
      way([[turn, ay], [turn, by]]);
      if (out) over(e, turn, bx, by);
      else over(e, ax, turn, ay);
      continue;
    }
    const lane = cells.get(chain[1]!)!.mid;
    const same = chain.slice(1, -1).every((k) => Math.abs(cells.get(k)!.mid - lane) < 60);
    const y = same ? chain.slice(1, -1).reduce((n, k) => n + cells.get(k)!.mid, 0) / (chain.length - 2) : lane;
    const [first, last] = [layer.get(e.from)!, layer.get(e.to)!];
    const right = (l: number): number => xs[l]! + Math.max(...columns[l]!.map((c) => c.w)) / 2;
    const left = (l: number): number => xs[l]! - Math.max(...columns[l]!.map((c) => c.w)) / 2;
    const via: P[] = [];
    let now = ay;
    let xNow = right(first) + 30;
    for (let l = first + 1; l < last; l++) {
      const mid = same ? y : cells.get(`${e.key}@${l}`)!.mid;
      if (Math.abs(mid - now) > 1) via.push([xNow, now], [xNow, mid]);
      now = mid;
      xNow = right(l) + 30;
    }
    const end = left(last) - 34;
    if (Math.abs(by - now) > 1) via.push([end, now], [end, by]);
    way(via);
    over(e, right(first) + 30, end, now);
  }
  for (const e of twin) {
    // The answer to an arrow runs right below it.
    const [a, b] = [placed.things.get(e.from)!, placed.things.get(e.to)!];
    const ask = placed.ways.get(forward.find((f) => f.from === e.to && f.to === e.from)!.key)!;
    const y = ask.points[0]![1] + (e.label.length ? 30 + e.label.length * look.label * LINE : 34);
    const fits = y < Math.min(a.y + a.touch, b.y + b.touch) - 8 && Math.abs(ask.points[0]![1] - ask.points.at(-1)![1]) < 1;
    if (fits) {
      placed.ways.set(e.key, { key: e.key, from: [e.from, 'l', y - a.y - mid(a)], to: [e.to, 'r', y - b.y - mid(b)], points: [[a.x - GAP, y], [b.x + b.w + GAP, y]] });
      over(e, b.x + b.w + GAP, a.x - GAP, y);
    } else back.add(e);
  }
  // Arrows that lead back run above everything.
  const ceiling = (): number => Math.min(...things.map((t) => t.y), ...[...placed.ways.values()].flatMap((w) => w.points.map((p) => p[1])), ...[...placed.labels.values()].map((l) => l.at[1] - l.size * UP));
  const used = new Map<string, number>();
  const slot = (t: Thing): number => {
    const n = used.get(t.id) ?? 0;
    used.set(t.id, n + 1);
    return [0, 28, -28, 52, -52][n % 5]! * Math.min(1, t.w / 150);
  };
  for (const e of [...back].sort((p, q) => Math.abs(layer.get(p.from)! - layer.get(p.to)!) - Math.abs(layer.get(q.from)! - layer.get(q.to)!))) {
    const [a, b] = [placed.things.get(e.from)!, placed.things.get(e.to)!];
    const self = a === b;
    const [sa, sb] = self ? [Math.min(34, a.w / 4), -Math.min(34, a.w / 4)] : [slot(a), slot(b)];
    const lane = ceiling() - 40;
    // With something above it, the way up begins at the side.
    const under = (t: Thing): boolean => columns[layer.get(t.id)!]!.some((c) => c.key !== t.id && c.mid < t.y + mid(t));
    const column = (t: Thing): [number, number] => {
      const w = Math.max(...columns[layer.get(t.id)!]!.map((c) => c.w)) / 2;
      return [xs[layer.get(t.id)!]! - w - 16 - 8 * (used.get(t.id) ?? 0), xs[layer.get(t.id)!]! + w + 16 + 8 * (used.get(t.id) ?? 0)];
    };
    const leave = under(a) && !self ? { end: [e.from, 'r', mid(a) - 16] as End, way: [[a.x + a.w + GAP, a.y + a.touch - 16], [column(a)[1], a.y + a.touch - 16], [column(a)[1], lane]] as P[] } : { end: [e.from, 't', sa] as End, way: [[a.x + a.w / 2 + sa, a.y - GAP], [a.x + a.w / 2 + sa, lane]] as P[] };
    const enter = under(b) && !self ? { end: [e.to, 'l', mid(b) - 16] as End, way: [[column(b)[0], lane], [column(b)[0], b.y + b.touch - 16], [b.x - GAP, b.y + b.touch - 16]] as P[] } : { end: [e.to, 't', sb] as End, way: [[b.x + b.w / 2 + sb, lane], [b.x + b.w / 2 + sb, b.y - GAP]] as P[] };
    const points = [...leave.way, ...enter.way];
    placed.ways.set(e.key, { key: e.key, from: leave.end, to: enter.end, via: points.slice(1, -1), points });
    over(e, leave.way.at(-1)![0], enter.way[0]![0], lane);
  }
  return box(placed, look);
}

/** The words next to a thing: right under it. */
export const noteAt = (t: Thing, i: number): P => [t.x + t.w / 2, t.y + t.h + 12 + t.notes.slice(0, i).reduce((n, x) => n + x.h + 8, 0) + t.notes[i]!.size * UP];
/** What everything covers, for the size of the whole and for the check. */
function covers(p: Placed, look: Look): { key: string; rect: Rect; of?: string }[] {
  const text = (rows: string[], size: number, [x, y]: P, mid: boolean, face = look.face): Rect => {
    const { w, h } = block(rows, size, face);
    return [mid ? x - w / 2 : x, y - size * UP, w, h];
  };
  return [
    ...[...p.things.values()].flatMap((t) => [{ key: t.id, rect: [t.x, t.y, t.w, t.h] as Rect }, ...t.notes.map((n, i) => ({ key: n.key, rect: text(n.rows, n.size, noteAt(t, i), true), of: t.id }))]),
    ...[...p.labels.values()].map((l) => ({ key: `label ${l.key}`, rect: text(l.rows, l.size, l.at, l.mid), of: l.key })),
  ];
}
/** Moves everything so that it starts at 0, 0, and measures it. */
function box(p: Placed, look: Look): Placed {
  const all = covers(p, look).map((c) => c.rect);
  const lines = [...p.ways.values()].flatMap((w) => w.points);
  const [x0, y0] = [Math.min(...all.map((r) => r[0]), ...lines.map((l) => l[0])), Math.min(...all.map((r) => r[1]), ...lines.map((l) => l[1] - 4))];
  const [x1, y1] = [Math.max(...all.map((r) => r[0] + r[2]), ...lines.map((l) => l[0])), Math.max(...all.map((r) => r[1] + r[3]), ...lines.map((l) => l[1] + 4))];
  move(p, -x0, -y0);
  return Object.assign(p, { w: x1 - x0, h: y1 - y0 });
}
function move(p: Placed, dx: number, dy: number): void {
  const by = (q: P): P => [q[0] + dx, q[1] + dy];
  for (const t of p.things.values()) Object.assign(t, { x: t.x + dx, y: t.y + dy });
  for (const w of p.ways.values()) Object.assign(w, { points: w.points.map(by), ...(w.via ? { via: w.via.map(by) } : {}) });
  for (const l of p.labels.values()) l.at = by(l.at);
}

/** A long row of things in two lines: to the right, and back to the left below. */
function snake(things: Thing[], edges: Edge[], look: Look): Placed | undefined {
  const next = new Map(edges.map((e) => [e.from, e]));
  const start = things.filter((t) => !edges.some((e) => e.to === t.id));
  if (start.length !== 1 || edges.length !== things.length - 1 || next.size !== edges.length) return undefined;
  const row = [start[0]!];
  while (next.has(row.at(-1)!.id)) row.push(things.find((t) => t.id === next.get(row.at(-1)!.id)!.to)!);
  if (row.length !== things.length || row.length < 4) return undefined;
  const half = Math.ceil(row.length / 2);
  const [one, two] = [row.slice(0, half), row.slice(half)];
  const between = (list: Thing[]): Edge[] => edges.filter((e) => list.some((t) => t.id === e.from) && list.some((t) => t.id === e.to));
  const [a, b] = [flow(one, between(one), look), flow(two, between(two), look)];
  // The second line runs the other way: everything is mirrored.
  for (const t of b.things.values()) t.x = b.w - t.x - t.w;
  for (const w of b.ways.values()) Object.assign(w, { from: [w.from[0], 'l', w.from[2]], to: [w.to[0], 'r', w.to[2]], ...(w.via ? { via: w.via.map(([x, y]): P => [b.w - x, y]) } : {}), points: w.points.map(([x, y]): P => [b.w - x, y]) });
  for (const l of b.labels.values()) l.at = [b.w - l.at[0], l.at[1]];
  move(b, Math.max(0, a.w - b.w), a.h + 56);
  if (b.w > a.w) move(a, b.w - a.w, 0);
  const all: Placed = { things: new Map([...a.things, ...b.things]), ways: new Map([...a.ways, ...b.ways]), labels: new Map([...a.labels, ...b.labels]), w: 0, h: 0 };
  const [p, q, e] = [one.at(-1)!, two[0]!, next.get(one.at(-1)!.id)!];
  const side = Math.max(p.x + p.w, q.x + q.w) + 44;
  const [y1, y2] = [p.y + mid(p), q.y + mid(q)];
  all.ways.set(e.key, { key: e.key, from: [p.id, 'r', 0], to: [q.id, 'r', 0], via: [[side, y1], [side, y2]], points: [[p.x + p.w + 10, y1], [side, y1], [side, y2], [q.x + q.w + 10, y2]] });
  if (e.label.length) all.labels.set(e.key, { key: e.key, rows: e.label, at: [side + 14, (y1 + y2) / 2], mid: false, size: look.label });
  return box(all, look);
}

/** Puts groups that are not connected next to each other, and below each other when a line is full. */
function pack(groups: Placed[], look: Look, most: number): Placed {
  const lines: Placed[][] = [[]];
  let x = 0;
  for (const g of groups) {
    if (lines.at(-1)!.length && x + g.w > most) {
      lines.push([]);
      x = 0;
    }
    lines.at(-1)!.push(g);
    x += g.w + 70;
  }
  const widths = lines.map((l) => l.reduce((n, g) => n + g.w, 0) + (l.length - 1) * 70);
  const wideAll = Math.max(...widths);
  let y = 0;
  const all: Placed = { things: new Map(), ways: new Map(), labels: new Map(), w: 0, h: 0 };
  lines.forEach((line, i) => {
    const high = Math.max(...line.map((g) => g.h));
    let at = (wideAll - widths[i]!) / 2;
    for (const g of line) {
      // Lists and code next to each other begin at the same height.
      const top = line.every((o) => [...o.things.values()].every((t) => t.kind === 'list' || t.kind === 'code'));
      move(g, at, y + (top ? 0 : (high - g.h) / 2));
      at += g.w + 70;
      g.things.forEach((v, k) => all.things.set(k, v));
      g.ways.forEach((v, k) => all.ways.set(k, v));
      g.labels.forEach((v, k) => all.labels.set(k, v));
    }
    y += high + 52;
  });
  return box(all, look);
}

type Board = { op: Op; key: string; step: number }[];
interface Code { rows: string[]; first: number; lang?: string }
/** What the drawing takes from the docs: the lines of a piece of code, and the symbol of a thing or of a language. */
export interface Source { code: (block: string, lines?: string) => Code | undefined; pic?: (name: string, tag?: string) => Pic | undefined; lang?: (name: string) => Pic | undefined }
/** Everything that will stand on one board, with its place. */
function arrange(board: Board, style: Style, source: Source, small = 1): Placed | undefined {
  const look = looks(style, small);
  const things = new Map<string, Thing>();
  const edges: Edge[] = [];
  let last: Thing | undefined;
  for (const { op, key } of board) {
    if (op.do === 'box' || op.do === 'code') {
      const id = op.id ?? key;
      if (things.has(id)) continue;
      const code = op.do === 'code' ? source.code(op.block ?? '', op.lines) : undefined;
      if (op.do === 'code' && !code) continue;
      const pic = code ? code.lang && source.lang?.(code.lang) : source.pic?.(op.text ?? '', op.icon);
      last = makeThing(op, id, look, style, pic || undefined, code);
      things.set(id, last);
    } else if (op.do === 'item') {
      const id = op.to ?? op.id ?? 'list';
      let list = things.get(id);
      if (!list || list.kind !== 'list') {
        if (list) continue;
        list = { id, kind: 'list', rows: [], size: look.box * 0.92, w: 0, h: 0, touch: 0, notes: [], items: [], x: 0, y: 0 };
        things.set(id, list);
      }
      list.items!.push({ key, rows: wrap(op.text ?? '', 430 * small, list.size, look.face), ...(op.color ? { ink: op.color as Ink } : {}) });
      last = list;
    } else if (op.do === 'arrow') {
      if (!op.from || !op.to || !things.has(op.from) || !things.has(op.to)) continue;
      edges.push({ key, from: op.from, to: op.to, label: op.text ? wrap(op.text, 170 * small, look.label, look.face, 2) : [], dashed: !!op.dashed });
    } else if (op.do === 'note') {
      const to = (op.to && things.get(op.to)) || last;
      if (!to || !op.text) continue;
      const rows = wrap(op.text, Math.max(230, to.w) * small, look.note, look.face);
      to.notes.push({ key, rows, size: look.note, ...block(rows, look.note, look.face), ink: (op.color as Ink) ?? 'blue' });
    }
  }
  if (!things.size) return undefined;
  for (const t of things.values()) {
    if (t.kind !== 'list') continue;
    t.w = Math.max(160, ...t.items!.flatMap((i) => i.rows.map((r) => wide(r, t.size, look.face) + 34)));
    t.h = t.touch = t.items!.reduce((n, i) => n + i.rows.length * t.size * LINE + 14, 0);
  }
  // What is connected belongs together.
  const group = new Map([...things.keys()].map((id) => [id, id]));
  const root = (id: string): string => (group.get(id) === id ? id : root(group.get(id)!));
  edges.forEach((e) => group.set(root(e.to), root(e.from)));
  const parts = [...new Set([...things.keys()].map(root))].map((r) => ({ list: [...things.values()].filter((t) => root(t.id) === r), edges: edges.filter((e) => root(e.from) === r) }));
  const most = W - 2 * EDGE;
  return pack(parts.map((p) => {
    const line = flow(p.list, p.edges, look);
    return line.w > most ? snake(p.list, p.edges, look) ?? line : line;
  }), look, most);
}

/** Everything that touches something else, or a line that runs through a thing. Must be empty. */
function troubles(p: Placed, look: Look): string[] {
  const all = covers(p, look);
  const out: string[] = [];
  const hit = (a: Rect, b: Rect, air = -2): boolean => a[0] < b[0] + b[2] + air && b[0] < a[0] + a[2] + air && a[1] < b[1] + b[3] + air && b[1] < a[1] + a[3] + air;
  all.forEach((a, i) => all.slice(i + 1).forEach((b) => hit(a.rect, b.rect) && out.push(`${a.key} × ${b.key}`)));
  for (const w of p.ways.values()) w.points.slice(1).forEach((q, i) => {
    const o = w.points[i]!;
    const line: Rect = [Math.min(o[0], q[0]), Math.min(o[1], q[1]), Math.abs(o[0] - q[0]), Math.abs(o[1] - q[1])];
    for (const c of all) if (!(c.of === w.key && c.key.startsWith('label')) && hit(line, c.rect, -4)) out.push(`way ${w.key} × ${c.key}`);
  });
  return out;
}

export interface Drawn { lesson: Lesson; troubles: string[] }
/** The whole lesson, ready for the board. */
export function compose(written: Pick<Talk, 'title'> & { steps: Pick<Talk['steps'][number], 'name' | 'say' | 'fresh' | 'draw'>[] }, style: Style, source: Source): Drawn {
  // Older lessons still have tags in their texts that nobody knew then.
  const talk = { ...written, steps: written.steps.map((s) => ({ ...s, draw: s.draw.map((op) => (op.text?.includes('#') && op.do !== 'code' ? { ...op, ...untag(op.text) } : op)) })) };
  const boards: Board[] = [];
  const boardOf: number[] = [];
  talk.steps.forEach((s, i) => {
    if (!i || s.fresh) boards.push([]);
    boardOf.push(boards.length - 1);
    s.draw.forEach((op, k) => boards.at(-1)!.push({ op, key: `s${i}d${k}`, step: i }));
  });
  const bad: string[] = [];
  const placed = boards.map((b) => {
    // The biggest letters that still fit on the board and touch nothing.
    let best: { p: Placed; look: Look; t: string[] } | undefined;
    for (const small of [1, 0.9, 0.8]) {
      const p = arrange(b, style, source, small);
      if (!p) return undefined;
      const look = looks(style, small);
      const t = troubles(p, look);
      if (!best || t.length < best.t.length || (t.length === best.t.length && best.p.w > W - 2 * EDGE)) best = { p, look, t };
      if (!t.length && p.w <= W - 2 * EDGE && p.h <= (H - TOP - 20) * 1.2) break;
    }
    bad.push(...best!.t);
    return best!;
  });
  // Every board has its own place below the one before it.
  let down = 0;
  const views = placed.map((b, i): Rect => {
    const [w, h] = [b?.p.w ?? 0, b?.p.h ?? 0];
    // A small drawing is looked at from closer, a big one from further away.
    const k = Math.max(0.76, (w + 2 * EDGE) / W, (h + TOP + 34) / H);
    const view: Rect = [0, down, Math.round(W * k), Math.round(H * k)];
    if (b) move(b.p, (view[2] - w) / 2, down + TOP + Math.max(0, (view[3] - TOP - 24 - h) / 2));
    down += view[3] + 190 + i;
    return view;
  });

  const steps = talk.steps.map((s, i): Step => {
    const n = boardOf[i]!;
    const [b, view] = [placed[n], views[n]!];
    const draw: Item[] = [];
    const marks = new Map<number, string>();
    let before = -1;
    /** Two things on the same word come one after the other. */
    const mark = (word = -1): { on?: string } => {
      if (word < 0 || word === before) return {};
      before = word;
      if (!marks.has(word)) marks.set(word, `w${word}`);
      return { on: marks.get(word)! };
    };
    if (i === 0) draw.push(...title(talk.title, style, view, mark(0)));
    else if (s.fresh) draw.push({ ...mark(0), text: s.name, at: [view[0] + EDGE, view[1] + 62], size: style !== 'problem' ? 36 : 33, ink: 'yellow' });
    if (b) s.draw.forEach((op, k) => draw.push(...items(op, `s${i}d${k}`, b.p, b.look, mark(op.at), source)));
    const text = wordsOf(s.say).map((w, k) => (marks.has(k) ? `{${marks.get(k)}}${w}` : w)).join(' ');
    return { name: s.name, view, say: { en: text, hi: [text, text] }, draw };
  });
  return { lesson: { doc: 'any', style, steps }, troubles: bad };
}
function title(text: string, style: Style, [x, y, w]: Rect, on: { on?: string }): Item[] {
  if (style === 'problem') return [{ ...on, text, at: [x + EDGE, y + 64], size: 38, ink: 'yellow' }];
  const long = wide(text, 40, 'hand') + 70;
  return [{ ...on, box: [x + (w - long) / 2, y + 22, long, 72], text, size: 40 }];
}
/** One thing of the writer as things the board can draw. */
function items(op: Op, key: string, p: Placed, look: Look, on: { on?: string }, source: Source): Item[] {
  const ink = op.color ? { ink: op.color as Ink } : {};
  const known = (id?: string): Thing | undefined => (id ? p.things.get(id) : undefined);
  if (op.do === 'box' || op.do === 'code') {
    const t = known(op.id ?? key);
    if (!t || (t.kind === 'code') !== (op.do === 'code')) return [];
    if (t.kind === 'pic') return [{ ...on, id: t.id, ...t.pic!, at: [t.x + t.w / 2, t.y + mid(t)], size: PIC, text: t.rows.join('\n'), letters: t.size, level: true, ...ink }];
    return [{ ...on, id: t.id, box: [t.x, t.y, t.w, t.h], text: t.rows.join('\n'), size: t.size, ...(t.pic ? { pic: t.pic } : {}), ...(t.kind === 'code' ? { code: true, round: 14 } : {}), ...ink }];
  }
  if (op.do === 'item') {
    const list = known(op.to ?? op.id ?? 'list');
    const i = list?.items?.findIndex((x) => x.key === key) ?? -1;
    if (!list || i < 0) return [];
    const y = list.y + list.items!.slice(0, i).reduce((n, x) => n + x.rows.length * list.size * LINE + 14, 0) + list.size * UP;
    const item = list.items![i]!;
    return [{ ...on, id: key, text: item.rows.map((r, k) => (k ? `   ${r}` : /^\d+[.)]/.test(r) ? r : `• ${r}`)).join('\n'), at: [list.x, y], size: list.size, ...ink }];
  }
  if (op.do === 'arrow') {
    const w = p.ways.get(key);
    if (!w) return [];
    const l = p.labels.get(key);
    return [
      { ...on, id: key, arrow: [w.from, w.to], ...(w.via ? { via: w.via } : {}), ...(op.dashed ? { dash: true } : {}), ...ink },
      ...(l ? [{ id: `${key}t`, text: l.rows.join('\n'), at: l.at, mid: l.mid, size: l.size, ink: (op.color as Ink) ?? 'grey' }] : []),
    ];
  }
  if (op.do === 'note') {
    for (const t of p.things.values()) {
      const i = t.notes.findIndex((n) => n.key === key);
      if (i >= 0) return [{ ...on, id: key, text: t.notes[i]!.rows.join('\n'), at: noteAt(t, i), mid: true, size: t.notes[i]!.size, ink: t.notes[i]!.ink }];
    }
    return [];
  }
  if (op.do === 'point') {
    const t = known(op.to ?? op.id) ?? [...p.things.values()].filter((x) => x.kind === 'code').at(-1);
    if (!t || t.kind !== 'code') return [];
    const [from, to] = range(op.lines, t.first!, t.first! + t.rows.length - 1);
    const y = t.y + 20 + (from - t.first!) * t.size * LINE;
    return [{ ...on, glow: [t.x + 12, y - 1, t.w - 24, (to - from + 1) * t.size * LINE + 2], ink: (op.color as Ink) ?? 'yellow' }];
  }
  if (op.do === 'good' || op.do === 'bad') {
    const t = known(op.to ?? op.id);
    if (!t || t.kind === 'list') return [];
    return op.do === 'good' ? [{ ...on, id: key, ring: t.id, ink: 'green' }] : [{ ...on, id: key, cross: t.id, ink: 'pink' }];
  }
  if (op.do === 'run') {
    const stops = op.path ?? [];
    const run = stops.slice(1).flatMap((to, i) => {
      const hit = [...p.ways.values()].find((w) => w.from[0] === stops[i] && w.to[0] === to);
      return hit ? [hit.key] : [];
    });
    return run.length ? [{ ...on, run }] : [];
  }
  const ids = (op.path ?? [op.to ?? op.id ?? '']).filter((id) => known(id)).flatMap((id) => [id, ...known(id)!.notes.map((n) => n.key), ...(known(id)!.items ?? []).map((x) => x.key)]).filter((id) => known(id)?.kind !== 'list');
  return ids.length ? [{ ...on, dim: ids, to: 0.25 }] : [];
}
/** "3-6" or "4", kept inside of what is there. */
export function range(lines: string | undefined, first: number, last: number): [number, number] {
  const [a, b] = (lines?.match(/\d+/g) ?? []).map(Number);
  const from = Math.min(Math.max(a ?? first, first), last);
  return [from, Math.min(Math.max(b ?? a ?? last, from), last)];
}
