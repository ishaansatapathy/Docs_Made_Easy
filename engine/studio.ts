// Our voices need a graphics card, and that stands at home, where nobody can reach it from outside. So the home comes to us:
// a program there (pipeline/studio.mjs) asks for the next lesson to speak, speaks it, and brings the recording. Nothing at home is open to the internet, and the server needs no graphics card.
// Everything here lives in the memory of this server. After a restart the page asks for its voice again, and the studio still has what it has spoken.
import { createHash, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import type { Input } from '../pipeline/record.mjs';
import type { Timing } from '../lib/class/types';
import { rented, turnOn } from './machine';
import { Refused } from './net';
import { Ear, tell } from './news';

/** A lesson to be spoken. name: the name of the recording. */
export interface Order extends Input { name: string }
export interface Spoken { mp3: Uint8Array; time: Timing[] }
interface Open { order: Order; /** Since when somebody waits for it. */ since: number; /** The last sign of whoever speaks it. 0: nobody has taken it. */ sign: number; bring: (s: Spoken) => void; stop: (e: Error) => void }
interface Studio { /** When somebody of ours was here. */ seen: number; /** When we tried to turn the rented computer on. */ woken?: number; open: Map<string, Open> }
const place = globalThis as { docsStudio?: Studio };
const studio: Studio = (place.docsStudio ??= { seen: 0, open: new Map() });
const NEWS = 'studio';

/** The studio asks again at least this often, and says as often that it is still speaking. Milliseconds, like all of these. */
export const HOLD = 25_000;
/** So long without a sign, and it is closed. Then its lesson is free for another one. */
const AWAY = 60_000;
/** So long a page waits for a studio that has gone away. A rented computer has to start first, and sometimes AWS has none free for a few minutes. */
const PATIENCE = 180_000;
const START = 900_000;
/** So often we try to turn the rented one on, as long as it does not come. */
const AGAIN = 30_000;

const mix = (s: string): Buffer => createHash('sha256').update(s).digest();
/** Whether this is our studio: it shows the word that only it and we know. */
export function isStudio(head: string | null): boolean {
  const word = process.env.VOICE_KEY ?? '';
  return word.length >= 32 && timingSafeEqual(mix(head ?? ''), mix(`Bearer ${word}`));
}
/** Whether somebody is there to speak. */
export const opened = (now = Date.now()): boolean => now - studio.seen < AWAY;
/** Whether lessons wait for a computer that is only just starting. */
export const waking = (): boolean => !opened() && rented();
/** The studio is here. Whoever waited for it to start hears so. */
function here(): void {
  const back = !opened();
  studio.seen = Date.now();
  if (back) for (const name of studio.open.keys()) tell(`voice ${name}`);
}
/** Turns the rented computer on, if nobody is here. */
function wake(now: number): void {
  if (!waking() || now - (studio.woken ?? 0) < AGAIN) return;
  studio.woken = now;
  turnOn().catch((e: Error) => {
    console.error('[engine] machine', e);
    for (const o of studio.open.values()) o.stop(e);
  });
}

/** Has a lesson spoken in the studio. Throws if it does not work there, or if the studio is gone for too long. */
export async function speakThere(order: Order, look = 5000): Promise<Spoken> {
  let clock: ReturnType<typeof setInterval> | undefined;
  try {
    return await new Promise<Spoken>((bring, stop) => {
      const mine: Open = { order, since: Date.now(), sign: 0, bring, stop };
      studio.open.set(order.name, mine);
      tell(NEWS);
      wake(Date.now());
      clock = setInterval(() => {
        const now = Date.now();
        if (now - Math.max(studio.seen, mine.since) > (rented() ? START : PATIENCE)) return stop(new Error('the studio is closed'));
        wake(now);
        if (mine.sign && now - mine.sign > AWAY) {
          mine.sign = 0;
          tell(NEWS);
        }
      }, look);
      clock.unref();
    });
  } finally {
    clearInterval(clock);
    studio.open.delete(order.name);
  }
}

/** The next lesson to speak. If there is none, it waits for one until HOLD is over. */
export async function nextOrder(signal?: AbortSignal, hold = HOLD): Promise<Order | undefined> {
  const ear = new Ear([NEWS]);
  const until = Date.now() + hold;
  try {
    for (;;) {
      if (signal?.aborted) return undefined;
      here();
      // The one that has waited longest.
      const free = [...studio.open.values()].find((o) => !o.sign);
      if (free) {
        free.sign = Date.now();
        return free.order;
      }
      if (Date.now() >= until) return undefined;
      await ear.next(until - Date.now(), signal);
    }
  } finally {
    ear.close();
  }
}
/** A sign from the studio that it is still speaking this one. Says whether somebody still wants it. */
export function stillAt(name: string): boolean {
  studio.seen = Date.now();
  const one = studio.open.get(name);
  if (one) one.sign = Date.now();
  return !!one;
}
/** The studio could not speak it. */
export function gaveUp(name: string, why: string): void {
  studio.seen = Date.now();
  studio.open.get(name)?.stop(new Error(`The studio: ${why.slice(0, 300)}`));
}
/** A step begins a moment before its first word, so the first one can begin a little before the sound. */
const second = z.number().min(-1).max(36_000);
const Time = z.array(z.object({ start: second, end: second, words: z.array(second).max(5000) })).min(1).max(500);
/** Takes a recording. Every step and every word has to have its time, or the board would run away from the voice. */
export function brought(name: string, mp3: Uint8Array, given: unknown): boolean {
  studio.seen = Date.now();
  const one = studio.open.get(name);
  if (!one) return false;
  const time = Time.parse(given);
  const sound = mp3.length > 1000 && ((mp3[0] === 0x49 && mp3[1] === 0x44 && mp3[2] === 0x33) || (mp3[0] === 0xff && (mp3[1]! & 0xe0) === 0xe0));
  if (!sound || time.length !== one.order.steps.length) throw new Refused('This is not the recording of this lesson.');
  one.bring({ mp3, time });
  return true;
}
