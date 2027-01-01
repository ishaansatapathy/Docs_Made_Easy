// Cuts the magenta sheets in art/raw into see-through pictures.
//   Moving figures: one strip of frames each, public/art/<id>.webp, sizes in lib/frames.json.
//   Single things:  one picture each, public/art/things/<name>.webp, sizes in lib/things.json.
//
//   npm run frames            everything
//   npm run frames -- id id   only these
//
// Frames are lined up on something that does not move, so a figure walks or reads without shaking.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

/**
 * x: what stays in place sideways. head = the hair, base = the lowest part, left/right = that edge, middle.
 * y: feet = every frame stands on the ground, sheet = jumps stay in the air, middle, left = foot of the leftmost part.
 */
const SHEETS = [
  { id: 'student-walk', x: 'head', y: 'feet' },
  { id: 'student-climb', x: 'head', y: 'feet' },
  { id: 'student-read', x: 'base', y: 'feet' },
  { id: 'student-cheer', x: 'head', y: 'sheet' },
  { id: 'student-laptop', x: 'base', y: 'feet' },
  { id: 'girl-confused', x: 'base', y: 'feet' },
  { id: 'dev-confused', x: 'base', y: 'feet' },
  { id: 'girl-happy', x: 'base', y: 'feet' },
  { id: 'dev-happy', x: 'base', y: 'feet' },
  { id: 'engine', x: 'base', y: 'feet' },
  { id: 'hitesh-chai', x: 'base', y: 'feet' },
  { id: 'hitesh-bust', x: 'base', y: 'feet', tall: 660 },
  { id: 'piyush-draw', x: 'base', y: 'feet' },
  { id: 'piyush-stand', x: 'base', y: 'feet' },
  { id: 'piyush-bust', x: 'base', y: 'feet', tall: 660 },
  { id: 'soft-bust', x: 'base', y: 'feet', tall: 660 },
  { id: 'meera-bust', x: 'base', y: 'feet', tall: 660 },
  { id: 'zoya-bust', x: 'base', y: 'feet', tall: 660 },
  { id: 'dada-bust', x: 'base', y: 'feet', tall: 660 },
  { id: 'rohan-bust', x: 'base', y: 'feet', tall: 660 },
  { id: 'arjan-bust', x: 'base', y: 'feet', tall: 660 },
  { id: 'chai-pour', x: 'base', y: 'feet', tall: 560 },
  { id: 'auto-ride', x: 'right', y: 'feet', tall: 400 },
  { id: 'guard-gate', x: 'left', y: 'left', tall: 420, grid: [2, 3] },
  { id: 'paper-tumble', x: 'middle', y: 'middle', tall: 300 },
];
const THINGS = [
  { id: 'doodles-chai', names: ['chai', 'biscuit', 'carrier', 'samosa', 'mic', 'bulb', 'water', 'cloche'], tall: 320 },
  { id: 'doodles-code', names: ['laptop', 'database', 'server', 'terminal', 'braces', 'seat', 'bug', 'stylus'], tall: 320 },
  { id: 'chai-stall', names: ['stall'], grid: [1, 1], tall: 900 },
];
const PAD = 6;
/** How much magenta makes a pixel background, and where it starts to be see-through. */
const SURE = 110;
const START = 20;

async function open(id) {
  const { data, info } = await sharp(await readFile(`art/raw/${id}.png`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H } = info;
  for (let i = 0; i < data.length; i += 4) {
    const shine = Math.min(data[i], data[i + 2]) - data[i + 1];
    if (shine <= START) continue;
    data[i + 3] = Math.round(255 * Math.max(0, (SURE - shine) / (SURE - START)));
    data[i] -= shine;
    data[i + 2] -= shine;
  }
  return { data, W, H, solid: (x, y) => data[(y * W + x) * 4 + 3] > 128, sheet: sharp(data, { raw: { width: W, height: H, channels: 4 } }) };
}

/** Splits a line of ink amounts into n groups by closing the smallest gaps. */
function groups(ink, n) {
  const runs = [];
  for (let i = 0; i < ink.length; i++) {
    if (ink[i] <= 1) continue;
    const last = runs.at(-1);
    if (last && last[1] === i - 1) last[1] = i;
    else runs.push([i, i]);
  }
  while (runs.length > n) {
    let k = 1;
    for (let i = 2; i < runs.length; i++) if (runs[i][0] - runs[i - 1][1] < runs[k][0] - runs[k - 1][1]) k = i;
    runs[k - 1][1] = runs[k][1];
    runs.splice(k, 1);
  }
  if (runs.length < n) throw new Error(`found ${runs.length} of ${n} drawings`);
  return runs;
}

/** The box around the ink inside x0..x1, y0..y1. */
function tight({ solid }, x0, x1, y0, y1) {
  const b = { x0: x1, x1: x0, y0: y1, y1: y0 };
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (solid(x, y)) {
    b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y);
  }
  return b;
}

/** All drawings of a sheet, row by row. With grid the sheet is cut into equal cells, else where nothing is drawn. */
function boxes(s, grid) {
  if (grid) {
    const [cols, rows] = grid;
    return Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) =>
      tight(s, Math.floor((c * s.W) / cols), Math.floor(((c + 1) * s.W) / cols) - 1, Math.floor((r * s.H) / rows), Math.floor(((r + 1) * s.H) / rows) - 1)));
  }
  const inkY = new Uint32Array(s.H);
  for (let y = 0; y < s.H; y++) for (let x = 0; x < s.W; x++) if (s.solid(x, y)) inkY[y]++;
  return groups(inkY, 2).map(([top, bottom]) => {
    const inkX = new Uint32Array(s.W);
    for (let y = top; y <= bottom; y++) for (let x = 0; x < s.W; x++) if (s.solid(x, y)) inkX[x]++;
    return groups(inkX, 4).map(([a, b]) => tight(s, a, b, top, bottom));
  });
}

function anchor(s, f, how) {
  const tall = f.y1 - f.y0;
  if (how === 'left') return f.x0;
  if (how === 'right') return f.x1;
  if (how === 'middle') return (f.x0 + f.x1) / 2;
  if (how === 'base') {
    const b = tight(s, f.x0, f.x1, Math.round(f.y1 - tall * 0.16), f.y1);
    return (b.x0 + b.x1) / 2;
  }
  // The middle of the hair: black pixels in the top of the figure.
  let sum = 0;
  let n = 0;
  for (let y = f.y0; y < f.y0 + tall * 0.2; y++) for (let x = f.x0; x <= f.x1; x++) {
    const i = (y * s.W + x) * 4;
    if (s.data[i + 3] > 200 && s.data[i] + s.data[i + 1] + s.data[i + 2] < 120) { sum += x; n++; }
  }
  return sum / n;
}

const lift = (s, f, k) => s.sheet.clone().extract({ left: f.x0, top: f.y0, width: f.x1 - f.x0 + 1, height: f.y1 - f.y0 + 1 }).resize({ width: Math.max(1, Math.round((f.x1 - f.x0 + 1) * k)) });

async function strip({ id, x, y, grid, tall = 620 }) {
  const s = await open(id);
  const frames = boxes(s, grid).flatMap((row) => {
    const floor = Math.max(...row.map((f) => f.y1));
    return row.map((f) => ({
      ...f,
      hold: anchor(s, f, x),
      floor: y === 'feet' ? f.y1 : y === 'sheet' ? floor : y === 'middle' ? (f.y0 + f.y1) / 2 : tight(s, f.x0, f.x0 + Math.round((f.x1 - f.x0) * 0.1), f.y0, f.y1).y1,
    }));
  });
  const left = Math.max(...frames.map((f) => f.hold - f.x0));
  const right = Math.max(...frames.map((f) => f.x1 - f.hold));
  const up = Math.max(...frames.map((f) => f.floor - f.y0));
  const down = Math.max(...frames.map((f) => f.y1 - f.floor));
  const k = tall / (up + down);
  const w = Math.ceil((left + right) * k) + PAD * 2;
  const h = tall + PAD * 2;
  const parts = await Promise.all(frames.map(async (f, i) => ({
    input: await lift(s, f, k).png().toBuffer(),
    left: i * w + PAD + Math.round((left - (f.hold - f.x0)) * k),
    top: PAD + Math.round((up - (f.floor - f.y0)) * k),
  })));
  const file = await sharp({ create: { width: w * frames.length, height: h, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(parts).webp({ quality: 86, alphaQuality: 92, effort: 5 }).toBuffer();
  await writeFile(`public/art/${id}.webp`, file);
  console.log(`${id}: ${frames.length} frames of ${w}x${h}, ${Math.round(file.length / 1024)} KB`);
  return [id, { src: `/art/${id}.webp`, w, h, n: frames.length, hold: +((left * k + PAD) / w).toFixed(4) }];
}

async function things({ id, names, grid = [4, 2], tall }) {
  const s = await open(id);
  return Promise.all(boxes(s, grid).flat().map(async (f, i) => {
    const k = Math.min(1, tall / Math.max(f.y1 - f.y0, f.x1 - f.x0));
    const { data, info } = await lift(s, f, k).webp({ quality: 88, alphaQuality: 92, effort: 5 }).toBuffer({ resolveWithObject: true });
    await writeFile(`public/art/things/${names[i]}.webp`, data);
    return [names[i], { src: `/art/things/${names[i]}.webp`, w: info.width, h: info.height }];
  }));
}

const only = process.argv.slice(2);
const wanted = (x) => !only.length || only.includes(x.id);
const old = async (file) => (only.length ? JSON.parse(await readFile(file, 'utf8')) : {});
await mkdir('public/art/things', { recursive: true });
const [strips, single] = await Promise.all([Promise.all(SHEETS.filter(wanted).map(strip)), Promise.all(THINGS.filter(wanted).map(things))]);
await writeFile('lib/frames.json', JSON.stringify({ ...(await old('lib/frames.json')), ...Object.fromEntries(strips) }, null, 2) + '\n');
await writeFile('lib/things.json', JSON.stringify({ ...(await old('lib/things.json')), ...Object.fromEntries(single.flat()) }, null, 2) + '\n');
