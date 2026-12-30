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

/** Who asks: the address that our own proxy has seen. It is the last one in the list, everything before it can be invented. */
export function visitor(headers: Headers): string {
  const ip = headers.get('x-forwarded-for')?.split(',').at(-1)?.trim().toLowerCase() || 'unknown';
  // One home has a whole block of the long addresses.
  return ip.includes(':') && !ip.includes('.') ? whole(ip).slice(0, 4).join(':') : ip;
}
/** "2a01:db8::1" has eight parts, some of them are left out. */
function whole(ip: string): string[] {
  const [a = '', b] = ip.split('::');
  const [first, last] = [a, b ?? ''].map((s) => (s ? s.split(':') : [])) as [string[], string[]];
  return b === undefined ? first : [...first, ...new Array<string>(Math.max(0, 8 - first.length - last.length)).fill('0'), ...last];
}
