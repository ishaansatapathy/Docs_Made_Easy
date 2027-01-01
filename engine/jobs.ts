// Work that takes longer than one request: who is working on what right now. It lives in the memory of this server.
import { AiError } from './ai';
import { tell } from './news';
import type { Progress } from './write';

interface Job { progress: Progress; done: Promise<unknown> }
interface Lane { running: number; waiting: (() => void)[] }
type Name = keyof typeof LANES;
/** So much of one kind runs at the same time. All others wait in line, so that many visitors at once make it slower, but never break it. */
const LANES = { docs: 3, voice: 3, write: 8 };
/** A line longer than this would only make people wait for nothing. */
const LINE = 200;
const place = globalThis as { docsJobs?: Map<string, Job>; docsLanes?: Record<Name, Lane> };
const jobs = (place.docsJobs ??= new Map<string, Job>());
const lanes = (place.docsLanes ??= Object.fromEntries(Object.keys(LANES).map((n) => [n, { running: 0, waiting: [] }])) as unknown as Record<Name, Lane>);
const laneOf = (key: string): Name => (/^(docs|voice) /.exec(key)?.[1] as Name | undefined) ?? 'write';

/** The work with this name, while it runs or waits. */
export const workOn = (key: string): Promise<unknown> | undefined => jobs.get(key)?.done;
export const running = (key: string): Progress | undefined => jobs.get(key)?.progress;
/** How much is running and waiting, for whoever watches this server. */
export const load = (): Record<Name, { running: number; waiting: number }> => Object.fromEntries(Object.entries(lanes).map(([n, l]) => [n, { running: l.running, waiting: l.waiting.length }])) as Record<Name, { running: number; waiting: number }>;
/** Starts a work. Whoever asks for the same while it runs gets the one that runs. */
export function start(key: string, work: (say: (p: Progress) => void) => Promise<unknown>): Promise<unknown> {
  const old = jobs.get(key);
  if (old) return old.done;
  const name = laneOf(key);
  const lane = lanes[name];
  if (lane.waiting.length >= LINE) throw new AiError('Very many people are learning right now. Try again in a minute.', 'busy');
  const job: Job = { progress: { steps: [], doing: 'waiting' }, done: Promise.resolve() };
  jobs.set(key, job);
  const run = async (): Promise<unknown> => {
    if (lane.running < LANES[name]) lane.running++;
    else await new Promise<void>((go) => lane.waiting.push(go));
    try {
      return await work((p) => {
        job.progress = p;
        tell(key);
      });
    } finally {
      // The next one takes the place, or it is free.
      const next = lane.waiting.shift();
      if (next) next();
      else lane.running--;
    }
  };
  job.done = run().finally(() => {
    jobs.delete(key);
    tell(key);
  });
  return job.done;
}
