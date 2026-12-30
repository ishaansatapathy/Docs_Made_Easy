// The engine from the command line: npm run docs -- <link or file>, or npm run docs -- --stats, or npm run docs -- --backup <folder>
import { existsSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { copy } from './backup';
import { begin } from './ingest';
import { coverage } from './map';
import { Refused } from './net';
import { stats } from './stats';
import { store } from './store';

const [what, ...flags] = process.argv.slice(2);
if (!what) throw new Error('Give a link or a file.');
const db = store();
if (what === '--stats') {
  console.log(await stats(db));
  process.exit();
}
if (what === '--backup') {
  const folder = flags[0] ?? process.env.ENGINE_BACKUP;
  if (!folder) throw new Error('Give a folder for the copy.');
  const { file, voices } = await copy(db, folder);
  console.log(`Saved to ${file}, with ${voices} new recordings.`);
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
