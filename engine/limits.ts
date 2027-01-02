// Protects this server and our money: how much work one visitor may start, and how much of it runs at the same time.
// What is saved already is never counted. Only new work is.

/** A memory of fixed size. What was not used for the longest time is forgotten first. */
export class Recent<V> {
  private all = new Map<string, V>();
  private readonly most: number;
  constructor(most: number) {
    this.most = most;
  }
  get size(): number {
    return this.all.size;
  }
  get(key: string): V | undefined {
    const v = this.all.get(key);
    if (v === undefined) return undefined;
    // A Map keeps the order in which things were put in. Put in again means: used last.
    this.all.delete(key);
    this.all.set(key, v);
    return v;
  }
  drop(key: string): void {
    this.all.delete(key);
  }
  set(key: string, v: V): void {
    this.all.delete(key);
    this.all.set(key, v);
    if (this.all.size > this.most) this.all.delete(this.all.keys().next().value!);
  }
}

/** The kinds of work that somebody can start: so many at once, and so many an hour after that. */
const RATES = {
  /** Reads docs that nobody has read before: up to 1500 pages. */
  docs: [6, 20],
  /** Writes a lesson or an answer. Whoever learns fast needs one a minute, and one ahead. */
  write: [20, 90],
  voice: [20, 90],
  /** Tries an AI key. Stolen keys are tried in long lists. */
  key: [10, 30],
  /** Signs in. */
  login: [15, 60],
  /** Opens a page to pay, or asks whether it was paid. */
  pay: [12, 60],
} as const satisfies Record<string, readonly [once: number, hour: number]>;
export type Work = keyof typeof RATES;

/** Too much in a short time. seconds: when it goes on. */
export class TooMuch extends Error {
  readonly seconds: number;
  constructor(seconds: number) {
    super(`That was a lot in a short time. Go on in ${seconds < 90 ? 'a minute' : `${Math.ceil(seconds / 60)} minutes`}.`);
    this.seconds = seconds;
  }
}

interface Bucket { left: number; at: number }
const place = globalThis as { docsBuckets?: Recent<Bucket> };
const buckets = (place.docsBuckets ??= new Recent<Bucket>(20_000));
/** Everybody has a bucket that fills up slowly. Each work takes one drop. An empty bucket means: wait. */
export function take(who: string, work: Work, now = Date.now()): void {
  const [once, hour] = RATES[work];
  const key = `${work} ${who}`;
  const was = buckets.get(key) ?? { left: once, at: now };
  const left = Math.min(once, was.left + ((now - was.at) / 3600_000) * hour);
  if (left < 1) throw new TooMuch(Math.ceil(((1 - left) / hour) * 3600));
  buckets.set(key, { left: left - 1, at: now });
}

/** Open lines cost memory. Whoever has too many of them gets one answer, and asks again later. */
const LINES = { all: 5000, each: 60 };
const open = ((globalThis as { docsOpen?: Map<string, number> }).docsOpen ??= new Map<string, number>());
export const linesOpen = (): number => [...open.values()].reduce((a, b) => a + b, 0);
/** Takes a line, if there is one left. Gives back what ends it. */
export function line(who: string): (() => void) | undefined {
  const mine = open.get(who) ?? 0;
  if (mine >= LINES.each || linesOpen() >= LINES.all) return undefined;
  open.set(who, mine + 1);
  let on = true;
  return () => {
    if (!on) return;
    on = false;
    const left = open.get(who)! - 1;
    if (left) open.set(who, left);
    else open.delete(who);
  };
}

/** Stops asking a service that is down. After some failures in a row everybody gets the answer "busy" at once, instead of waiting for the next failure. After the pause one request finds out whether it works again. */
export class Breaker {
  private all = new Recent<{ fails: number; until: number }>(5000);
  private readonly most: number;
  private readonly pause: number;
  constructor(most = 4, pause = 30_000) {
    this.most = most;
    this.pause = pause;
  }
  open(name: string, now = Date.now()): boolean {
    const b = this.all.get(name);
    if (!b || b.fails < this.most) return false;
    if (now < b.until) return true;
    // This one tries. All others wait for what it finds out.
    b.until = now + this.pause;
    return false;
  }
  worked(name: string): void {
    this.all.set(name, { fails: 0, until: 0 });
  }
  failed(name: string, now = Date.now()): void {
    this.all.set(name, { fails: (this.all.get(name)?.fails ?? 0) + 1, until: now + this.pause });
  }
}

/** Who asks: the address that our own proxy has seen. It is the last one in the list, everything before it can be invented. Railway writes it into a line of its own, and there only that one is sure. */
export function visitor(headers: Headers): string {
  const seen = process.env.RAILWAY_ENVIRONMENT_ID ? headers.get('x-real-ip') : headers.get('x-forwarded-for');
  const ip = seen?.split(',').at(-1)?.trim().toLowerCase() || 'unknown';
  // One home has a whole block of the long addresses.
  return ip.includes(':') && !ip.includes('.') ? whole(ip).slice(0, 4).join(':') : ip;
}
/** "2a01:db8::1" has eight parts, some of them are left out. */
function whole(ip: string): string[] {
  const [a = '', b] = ip.split('::');
  const [first, last] = [a, b ?? ''].map((s) => (s ? s.split(':') : [])) as [string[], string[]];
  return b === undefined ? first : [...first, ...new Array<string>(Math.max(0, 8 - first.length - last.length)).fill('0'), ...last];
}
