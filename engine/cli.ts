// The engine from the command line: npm run docs -- <link or file>, or one of these:
//   --stats                       what the shared lessons save
//   --backup <folder>             a copy of the database and the recordings
//   --give <address> [docs ...]   puts docs into the history of the person with this email address, before they have ever signed in. Without docs: all from the web
//   --places <address> <number>   gives a person more docs, for a team that has paid in another way
//   --move                        brings the file on this computer into the database that DATABASE_URL names
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { copy } from './backup';
import { begin } from './ingest';
import { coverage } from './map';
import { Refused } from './net';
import { roomOf } from './pay';
import { stats } from './stats';
import { home, server, Store, store } from './store';

const [what, ...flags] = process.argv.slice(2);
if (!what) throw new Error('Give a link or a file.');
if (what === '--move') {
  const [address, file] = [process.env.DATABASE_URL, join(home(), 'docs.db')];
  if (!address) throw new Error('DATABASE_URL is missing in .env.');
  if (!existsSync(file)) throw new Error('There is no database on this computer.');
  const [from, to] = [new Store(file), server(address)];
  const moved = await from.moveTo(to);
  console.log(Object.entries(moved).filter(([, n]) => n).map(([table, n]) => `${table}: ${n}`).join('\n'));
  await Promise.all([from.close(), to.close()]);
  process.exit();
}
const db = store();
if (what === '--stats') {
  console.log(await stats(db));
  process.exit();
}
if (what === '--give') {
  const [address, ...some] = flags;
  if (!address || !/^\S+@\S+\.\S+$/.test(address)) throw new Error('Give an email address.');
  const docs = (await db.docs()).filter((d) => (some.length ? some.includes(d.id) : /^https?:/.test(d.url)));
  const { id } = await db.people.expect(address);
  await db.people.note(id, docs.map((d) => ({ doc: d.id })), true);
  console.log(`In the history now: ${(await db.people.history(id)).map((h) => h.title).join(', ')}.`);
  process.exit();
}
if (what === '--places') {
  const [address, size] = [flags[0] ?? '', Number(flags[1])];
  if (!/^\S+@\S+\.\S+$/.test(address) || !Number.isInteger(size) || size < 1) throw new Error('Give an email address and a number.');
  const { id } = await db.people.expect(address);
  await db.people.plans.give(id, size, `gift-${randomUUID()}`);
  const { used, total } = await roomOf(db, id);
  console.log(`${total} docs now, ${used} of them in use.`);
  process.exit();
}
if (what === '--backup') {
  const folder = flags[0] ?? process.env.ENGINE_BACKUP;
  if (!folder) throw new Error('Give a folder for the copy.');
  const { file, voices } = await copy(db, folder);
  console.log(`${file ? `Saved to ${file}` : 'The database makes its own copies'}, ${voices} new recordings are saved.`);
  process.exit();
}
const start = Date.now();
try {
  const { id, go } = await begin(db, existsSync(what) ? { file: { name: basename(what), data: readFileSync(what) } } : { link: what });
  const found = Date.now() - start;
  await go?.();
  const [doc, pages, sections, chapters, lessons] = [(await db.doc(id))!, await db.pages(id), await db.sections(id), await db.chapters(id), await db.lessons(id)];
  const c = coverage(sections, lessons);
  const states = ['ready', 'empty', 'failed'].map((s) => `${pages.filter((p) => p.state === s).length} ${s}`).join(', ');
  const gaps = pages.flatMap((p) => p.gaps);
  console.log(`\n### ${doc.title} | ${id} | from ${doc.from} | found in ${found} ms, read in ${Date.now() - start - found} ms`);
  console.log(`${pages.length} pages (${states}) | ${pages.reduce((n, p) => n + p.words, 0).toLocaleString('en')} words | ${sections.length} sections | blocks ${c.blocks}, held ${c.held}, twice ${c.twice} | ${chapters.length} chapters, ${lessons.length} lessons (${['idea', 'list', 'aside'].map((k) => `${lessons.filter((l) => l.kind === k).length} ${k}`).join(', ')}), about ${Math.round(lessons.reduce((n, l) => n + l.words, 0) / lessons.length)} words each | gaps ${gaps.length}`);
  if (doc.note) console.log(doc.note);
  if (flags.includes('--map')) for (const ch of chapters.slice(0, Number(flags[1] ?? 12))) console.log(`${String(ch.nr).padStart(3)} ${ch.within ? `${ch.within} › ` : ''}${ch.title}: ${lessons.filter((l) => l.chapter === ch.nr).map((l) => `${l.title} (${l.words}${l.kind === 'idea' ? '' : ` ${l.kind}`})`).join(' · ')}`);
  for (const p of pages.filter((x) => x.state !== 'ready').slice(0, flags.includes('--map') ? 12 : 4)) console.log(`  - ${p.state}: ${p.url} ${p.note ?? ''}`);
} catch (e) {
  if (!(e instanceof Refused)) throw e;
  console.log(e.message);
  process.exitCode = 1;
}
