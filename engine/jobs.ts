// Work that takes longer than one request: who is working on what right now. It lives in the memory of this server.
import type { Progress } from './write';

interface Job { progress: Progress; done: Promise<unknown> }
const place = globalThis as { docsJobs?: Map<string, Job> };
const jobs = (place.docsJobs ??= new Map<string, Job>());

export const running = (key: string): Progress | undefined => jobs.get(key)?.progress;
/** Starts a work. Whoever asks for the same while it runs gets the one that runs. */
export function start(key: string, work: (say: (p: Progress) => void) => Promise<unknown>): Promise<unknown> {
  const old = jobs.get(key);
  if (old) return old.done;
  const job: Job = { progress: { steps: [], doing: 'waiting' }, done: Promise.resolve() };
  jobs.set(key, job);
  job.done = work((p) => void (job.progress = p)).finally(() => jobs.delete(key));
  return job.done;
}
