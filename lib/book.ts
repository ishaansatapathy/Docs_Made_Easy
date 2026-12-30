// A giant open book drawn with ink on a canvas: every page is bent and put into perspective here, then drawn as lines.

export interface View {
  /** Middle of the spine on the canvas. */
  cx: number;
  cy: number;
  /** Width of one page in pixels. */
  s: number;
}
type P = [x: number, y: number];

/** Everything is measured in page widths. */
export const DEEP = 1.2;
const TILT = 0.62;
const YAW = -0.13;
const FAR = 4.4;
const ACROSS = 12;
const DOWN = 4;
const INK = '#141414';

/** x to the right of the spine, y away from us, z up. */
export function project({ cx, cy, s }: View, x: number, y: number, z = 0): [x: number, y: number, scale: number] {
  const py = y - DEEP / 2;
  const rx = x * Math.cos(YAW) - py * Math.sin(YAW);
  const ry = x * Math.sin(YAW) + py * Math.cos(YAW);
  const k = FAR / (FAR + ry * Math.cos(TILT) - z * Math.sin(TILT));
  return [cx + rx * s * k, cy - (ry * Math.sin(TILT) + z * Math.cos(TILT)) * s * k, k];
}

/** The page at t: 0 lies on the right, 1 lies on the left. */
function bend(view: View, t: number, lift: number): P[][] {
  return Array.from({ length: DOWN + 1 }, (_, j) => {
    const v = j / DOWN;
    // The corner next to us goes first, as if somebody pulled it.
    const near = Math.min(1, Math.max(0, t + 0.2 * (0.5 - v) * Math.sin(Math.PI * t)));
    const turned = 0.5 - 0.5 * Math.cos(Math.PI * near);
    const air = Math.sin(Math.PI * near) * Math.cos(Math.PI * near);
    let x = 0;
    let z = lift;
    const row: P[] = [project(view, 0, v * DEEP, z).slice(0, 2) as P];
    for (let i = 0; i < ACROSS; i++) {
      const u = (i + 0.5) / ACROSS;
      // Lying pages swell next to the spine. Flying pages are pulled at the edge first and held back by the air later.
      const angle = (0.8 * Math.exp(-u * 6) - 0.05 * u) * (1 - 2 * turned) + Math.PI * turned + air * 1.7 * u;
      x += Math.cos(angle) / ACROSS;
      z += Math.sin(angle) / ACROSS;
      row.push(project(view, x, v * DEEP, z).slice(0, 2) as P);
    }
    return row;
  });
}

const random = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
const wobble = (i: number): number => {
  const x = Math.sin(i * 127.1) * 43758.5453;
  return x - Math.floor(x) - 0.5;
};

/** What is printed on one side: r goes from left to right, q from top to bottom, both 0 to 1. */
type Mark = { line: P[]; width?: number } | { fill: P[] } | { word: string; at: P; size: number };

export function print(title: string, seed: number): Mark[] {
  const rnd = random(seed * 7919 + 13);
  const out: Mark[] = [{ word: title, at: [0.1, 0.17], size: Math.min(0.15, 1.35 / title.length) }];
  let q = 0.26;
  const text = (n: number): void => {
    for (let i = 0; i < n; i++, q += 0.044) out.push({ line: [[0.1, q], [i === n - 1 ? 0.35 + rnd() * 0.3 : 0.8 + rnd() * 0.1, q]] });
    q += 0.02;
  };
  const code = (): void => {
    const h = 0.17;
    out.push({ fill: [[0.1, q], [0.9, q], [0.9, q + h], [0.1, q + h]] });
    for (let i = 0; i < 3; i++) out.push({ line: [[0.15 + (i === 1 ? 0.06 : 0), q + 0.045 + i * 0.042], [0.4 + rnd() * 0.42, q + 0.045 + i * 0.042]], width: -1 });
    q += h + 0.05;
  };
  const boxes = (): void => {
    const h = 0.12;
    for (const x of [0.1, 0.62]) out.push({ line: [[x, q], [x + 0.28, q], [x + 0.28, q + h], [x, q + h], [x, q]], width: 1.4 });
    out.push({ line: [[0.4, q + h / 2], [0.59, q + h / 2]] }, { line: [[0.54, q + h / 2 - 0.022], [0.59, q + h / 2], [0.54, q + h / 2 + 0.022]] });
    q += h + 0.055;
  };
  const parts = [() => text(3), code, () => text(4), boxes, () => text(2)];
  for (let i = Math.floor(rnd() * parts.length); q < 0.78; i++) parts[i % parts.length]!();
  while (q < 0.93) text(2);
  return out;
}

/** Draws one bent page with its two sides. take changes the wobble of the hand. */
function page(ctx: CanvasRenderingContext2D, view: View, t: number, lift: number, front: Mark[], back: Mark[], take: number): void {
  const g = bend(view, t, lift);
  const ink = Math.max(1.1, view.s / 210);
  /** Where u, v of the page is on the canvas. */
  const spot = (u: number, v: number): P => {
    const a = Math.min(ACROSS - 1e-6, Math.max(0, u * ACROSS));
    const b = Math.min(DOWN - 1e-6, Math.max(0, v * DOWN));
    const [i, j] = [Math.floor(a), Math.floor(b)];
    const [fx, fy] = [a - i, b - j];
    const mix = (k: 0 | 1): number => (g[j]![i]![k] * (1 - fx) + g[j]![i + 1]![k] * fx) * (1 - fy) + (g[j + 1]![i]![k] * (1 - fx) + g[j + 1]![i + 1]![k] * fx) * fy;
    return [mix(0), mix(1)];
  };
  /** True where we see the front. */
  const seesFront = (u: number, v: number): boolean => {
    const i = Math.min(ACROSS - 1, Math.floor(u * ACROSS));
    const j = Math.min(DOWN - 1, Math.floor(v * DOWN));
    const [o, a, b] = [g[j]![i]!, g[j]![i + 1]!, g[j + 1]![i]!];
    return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]) < 0;
  };
  const flying = t > 0.01 && t < 0.99;

  for (let i = 0; i < ACROSS; i++) {
    ctx.beginPath();
    for (let j = 0; j <= DOWN; j++) ctx.lineTo(...g[j]![i]!);
    for (let j = DOWN; j >= 0; j--) ctx.lineTo(...g[j]![i + 1]!);
    ctx.closePath();
    ctx.fillStyle = ctx.strokeStyle = flying && !seesFront((i + 0.5) / ACROSS, 0.5) === t < 0.5 ? '#f1ece1' : '#ffffff';
    ctx.lineWidth = 1;
    ctx.fill();
    ctx.stroke();
  }

  for (const isFront of [true, false]) {
    const place = (r: number, q: number): P => spot(isFront ? r : 1 - r, 1 - q);
    const seen = (r: number, q: number): boolean => seesFront(isFront ? r : 1 - r, 1 - q) === isFront;
    (isFront ? front : back).forEach((m, n) => {
      if ('word' in m) {
        let r = m.at[0];
        ctx.fillStyle = INK;
        for (const letter of m.word) {
          const wide = (ctx.measureText(letter).width / 100) * m.size;
          if (seen(r, m.at[1])) {
            const o = place(r, m.at[1]);
            const a = place(r + 0.02, m.at[1]);
            const b = place(r, m.at[1] + 0.02);
            const across = m.size / 100 / 0.02;
            const down = m.size / DEEP / 100 / 0.02;
            ctx.save();
            ctx.transform((a[0] - o[0]) * across, (a[1] - o[1]) * across, (b[0] - o[0]) * down, (b[1] - o[1]) * down, o[0], o[1]);
            ctx.fillText(letter, 0, 0);
            ctx.restore();
          }
          r += wide;
        }
        return;
      }
      if ('fill' in m) {
        const [[r0, q0], , [r1, q1]] = m.fill as [P, P, P, P];
        if (!seen((r0 + r1) / 2, (q0 + q1) / 2)) return;
        ctx.beginPath();
        for (let k = 0; k <= 8; k++) ctx.lineTo(...place(r0 + ((r1 - r0) * k) / 8, q0));
        for (let k = 8; k >= 0; k--) ctx.lineTo(...place(r0 + ((r1 - r0) * k) / 8, q1));
        ctx.closePath();
        ctx.fillStyle = INK;
        ctx.fill();
        return;
      }
      ctx.strokeStyle = m.width === -1 ? '#ffffff' : INK;
      ctx.lineWidth = ink * (m.width && m.width > 0 ? m.width : 0.85);
      ctx.beginPath();
      let on = false;
      for (let k = 1; k < m.line.length; k++) {
        const [[r0, q0], [r1, q1]] = [m.line[k - 1]!, m.line[k]!];
        const bits = Math.max(1, Math.ceil(Math.hypot(r1 - r0, q1 - q0) * 11));
        for (let b = k === 1 ? 0 : 1; b <= bits; b++) {
          const r = r0 + ((r1 - r0) * b) / bits;
          const q = q0 + ((q1 - q0) * b) / bits + wobble(n * 31 + k * 7 + b + take * 53) * 0.007;
          if (!seen(r, q)) { on = false; continue; }
          const p = place(r, q);
          if (on) ctx.lineTo(...p);
          else ctx.moveTo(...p);
          on = true;
        }
      }
      ctx.stroke();
    });
  }

  ctx.strokeStyle = INK;
  ctx.lineWidth = ink * 1.7;
  ctx.beginPath();
  const edge: P[] = [...g[0]!, ...g.slice(1).map((row) => row[ACROSS]!), ...[...g[DOWN]!].reverse().slice(1), ...g.slice(0, -1).reverse().map((row) => row[0]!)];
  edge.forEach(([x, y], i) => ctx.lineTo(x + wobble(i + take * 17) * ink * 0.9, y + wobble(i + take * 17 + 99) * ink * 0.9));
  ctx.closePath();
  ctx.stroke();
}

/** Leaves start this far apart, so more than one is in the air. */
const APART = 0.5;

/** The whole book. turned counts the leaves that have been turned; it may grow for ever. */
export function drawBook(ctx: CanvasRenderingContext2D, view: View, turned: number, sides: Mark[][], font: string, cover: string, take: number): void {
  const ink = Math.max(1.4, view.s / 130);
  const side = (n: number): Mark[] => sides[((n % sides.length) + sides.length) % sides.length]!;
  ctx.save();
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.font = `800 100px ${font}`;
  ctx.textBaseline = 'alphabetic';

  // The cover, then a few edges of the pages below.
  const flat = (x0: number, x1: number, y0: number, y1: number, z: number, fill: string, width: number): void => {
    ctx.beginPath();
    for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as const) ctx.lineTo(...(project(view, x, y, z).slice(0, 2) as P));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.strokeStyle = INK;
    ctx.lineWidth = width;
    ctx.fill();
    ctx.stroke();
  };
  flat(-1.07, 1.07, -0.06, DEEP + 0.06, -0.15, cover, ink * 1.3);
  flat(-1.07, 1.07, -0.06, DEEP + 0.06, -0.12, cover, ink * 1.3);
  for (let k = 5; k > 0; k--) {
    page(ctx, view, 1, -k * 0.021, [], [], k);
    page(ctx, view, 0, -k * 0.021, [], [], k + 7);
  }

  const first = Math.floor((turned - 1) / APART) + 1;
  const last = Math.floor(turned / APART);
  page(ctx, view, 1, 0, side(first * 2 - 2), side(first * 2 - 1), take);
  page(ctx, view, 0, 0, side(last * 2 + 2), side(last * 2 + 3), take);
  const flying = [];
  for (let n = first; n <= last; n++) flying.push({ n, t: Math.min(1, Math.max(0, turned - n * APART)) });
  flying.sort((a, b) => Math.abs(b.t - 0.5) - Math.abs(a.t - 0.5));
  for (const { n, t } of flying) page(ctx, view, t, 0.004, side(n * 2), side(n * 2 + 1), take);
  ctx.restore();
}
