// Whoever waits for something hears at once when it has changed, instead of asking again and again. News only says "look again": what is true stands in the database.
// It reaches everybody on this server. With more than one server the others notice it at their next look (LOOK), and "tell" is the one place to put a line between them.

/** By topic: "who <person>", "docs <id>", "voice <name>", or the name of a job. */
const place = globalThis as { docsNews?: Map<string, Set<() => void>> };
const ears = (place.docsNews ??= new Map<string, Set<() => void>>());
/** So often somebody who waits looks even without news, in milliseconds. */
export const LOOK = 30_000;

export function tell(about: string): void {
  for (const hear of [...(ears.get(about) ?? [])]) hear();
}
/** Listens from the moment it is made, so nothing gets lost between looking and waiting. It has to be closed. */
export class Ear {
  private heard = false;
  private wake: (() => void) | undefined;
  private readonly about: string[];
  constructor(about: string[]) {
    this.about = about;
    for (const a of about) ears.set(a, (ears.get(a) ?? new Set()).add(this.hear));
  }
  private readonly hear = (): void => {
    this.heard = true;
    this.wake?.();
  };
  /** Waits for news, but not longer than this. If there was some since the last time, it does not wait. */
  async next(ms: number, signal?: AbortSignal): Promise<void> {
    if (!this.heard && !signal?.aborted && ms > 0) {
      await new Promise<void>((go) => {
        const timer = setTimeout(go, ms);
        this.wake = () => {
          clearTimeout(timer);
          go();
        };
        signal?.addEventListener('abort', this.wake, { once: true });
      });
      if (this.wake) signal?.removeEventListener('abort', this.wake);
      this.wake = undefined;
    }
    this.heard = false;
  }
  close(): void {
    for (const a of this.about) {
      const all = ears.get(a);
      all?.delete(this.hear);
      if (!all?.size) ears.delete(a);
    }
  }
}
