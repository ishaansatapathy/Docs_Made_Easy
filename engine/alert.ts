// Tells us when something is wrong, before a reader does. ALERT_URL is an address that takes messages, like the webhook of a Slack or Discord channel.
import { LOCAL } from './http';
import type { Store } from './store';

/** We look so often. */
const EVERY = 5 * 60_000;
/** The same thing is said again after this time, if it is still so. */
const AGAIN = 6 * 3600_000;
/** So many errors between two looks are not an accident any more. */
const ERRORS = 5;

export interface Watch { errors?: number; day?: string; said: Map<string, number> }
/** What is wrong right now. Everything is said once, then again only after some hours. */
export async function look(store: Store, was: Watch, now = Date.now()): Promise<string[]> {
  const wrong = new Map<string, string>();
  const day = new Date(now).toISOString().slice(0, 10);
  try {
    await store.works();
    const errors = await store.counted('error', day);
    // The count begins again every day.
    const fresh = errors - (was.day === day ? (was.errors ?? errors) : was.day ? 0 : errors);
    [was.day, was.errors] = [day, errors];
    if (fresh >= ERRORS) wrong.set('errors', `${fresh} errors in the last minutes, most at ${(await store.counts('error', day))[0]?.name}.`);
    for (const [what, name, limit] of [['our key', 'lessons with our AI key', Number(process.env.AI_PER_DAY || 100)], ['voice credits', 'voice credits', Number(process.env.VOICE_PER_DAY || 0)]] as const) {
      const used = LOCAL || !limit ? 0 : await store.counted(what, day);
      if (used >= limit * 0.8 && used) wrong.set(what, `${used} of ${limit} ${name} for today are used.`);
    }
  } catch (e) {
    // Never the message itself: it could hold the address of the database.
    wrong.set('database', `The database does not answer (${(e as { code?: string }).code ?? (e as Error).name}).`);
  }
  const out = [...wrong].filter(([what]) => now - (was.said.get(what) ?? 0) >= AGAIN);
  for (const [what] of out) was.said.set(what, now);
  // As soon as it is good again, the next time counts as new.
  for (const what of was.said.keys()) if (!wrong.has(what) && what !== 'errors') was.said.delete(what);
  return out.map(([, text]) => text);
}
/** Slack reads "text", Discord reads "content". */
export async function send(url: string, text: string): Promise<boolean> {
  const said = `Docs Made Easy: ${text}`;
  return fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: said, content: said }), signal: AbortSignal.timeout(10_000) }).then((r) => r.ok, () => false);
}
/** Looks again and again, as long as this server runs. */
export function watch(store: () => Store, url: string): void {
  const was: Watch = { said: new Map() };
  const go = async (): Promise<void> => {
    const wrong = await look(store(), was);
    if (wrong.length && !(await send(url, wrong.join(' ')))) console.error('[engine] alert could not be sent:', wrong.join(' '));
  };
  void go();
  setInterval(() => void go(), EVERY).unref();
}
