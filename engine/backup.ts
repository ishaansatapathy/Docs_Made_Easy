// Copies of everything that cost money: the lessons in the database, and the recordings.
import { copyFile, mkdir, readdir, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { home, type Store } from './store';

/** So many days are kept. */
const DAYS = 7;
const NAME = /^docs-\d{4}-\d\d-\d\d\.db$/;

/** One copy of the database for every day. A database on a server is copied by its company, so then only the recordings are ours to keep. Recordings never change, so only the new ones are copied, and none is ever deleted. */
export async function copy(store: Store, folder: string, day = new Date().toISOString().slice(0, 10)): Promise<{ file?: string; voices: number }> {
  await mkdir(join(folder, 'voice'), { recursive: true });
  const file = join(folder, `docs-${day}.db`);
  // Under its real name only when it is whole.
  if (store.copies) {
    await rm(`${file}.part`, { force: true });
    await store.copyTo(`${file}.part`);
    await rename(`${file}.part`, file);
  }
  const there = new Set(await readdir(join(folder, 'voice')));
  const fresh = (await readdir(join(home(), 'voice')).catch(() => [] as string[])).filter((f) => !there.has(f) && !f.endsWith('.part'));
  for (const f of fresh) {
    await copyFile(join(home(), 'voice', f), join(folder, 'voice', `${f}.part`));
    await rename(join(folder, 'voice', `${f}.part`), join(folder, 'voice', f));
  }
  const old = (await readdir(folder)).filter((f) => NAME.test(f)).sort().slice(0, -DAYS);
  for (const f of old) await rm(join(folder, f));
  return { ...(store.copies ? { file } : {}), voices: fresh.filter((f) => f.endsWith('.mp3')).length };
}

/** Makes a copy now and then every day, as long as this server runs. */
export function everyDay(store: () => Store, folder: string): void {
  const go = (): void => void copy(store(), folder).catch((e: unknown) => console.error('[engine] backup', e));
  go();
  setInterval(go, 24 * 3600_000).unref();
}
