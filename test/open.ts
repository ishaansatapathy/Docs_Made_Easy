// A new store for a test: in a file, or in a real Postgres that runs inside of this program. TEST_DB=server runs every test there.
import type { Lines } from '../engine/db';
import type { Store } from '../engine/store';

export type Kind = 'file' | 'server';
export async function open(file: string, kind: Kind = process.env.TEST_DB === 'server' ? 'server' : 'file'): Promise<Store> {
  // Later than the settings that a test makes.
  const { serverOn, Store } = await import('../engine/store');
  return new Store(kind === 'file' ? file : serverOn(await postgres()));
}
export async function postgres(): Promise<Lines> {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = await PGlite.create();
  const ask = async (on: Pick<typeof db, 'query'>, sql: string, values?: unknown[]) => {
    const { rows, affectedRows } = await on.query(sql, values);
    return { rows, rowCount: affectedRows ?? 0 };
  };
  // It has one line only. Whoever needs it alone waits until it is free.
  let last: Promise<unknown> = Promise.resolve();
  const next = <T>(work: () => Promise<T>): Promise<T> => {
    const now = last.then(work, work);
    last = now.catch(() => undefined);
    return now;
  };
  return {
    query: (sql, values) => next(() => ask(db, sql, values)),
    alone: (work) => next(() => work({ query: (sql, values) => ask(db, sql, values) })),
    end: () => next(() => db.close()),
  };
}
