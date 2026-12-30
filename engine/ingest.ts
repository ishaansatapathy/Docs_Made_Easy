// The first step of everything: reads the docs behind a link once, keeps all of it, and makes the map of chapters and lessons.
import { makeMap } from './map';
import { link, Refused } from './net';
import { openFile, openLink, readPage, type Doc, type Opened } from './read';
import { hash, type DocRow, type PageRow, type Store } from './store';
import { plain, weight, type Section } from './types';

/** So many pages at the same time from one website. */
const HANDS = 6;
const MOST_PAGES = 1500;
/** Docs are looked at again after this time. Only changed pages are read then. */
const FRESH = 24 * 3600_000;
/** If that does not work, it is tried again after this time. */
const SOON = 3600_000;

const slash = (url: string): string => url.replace(/\/$/, '');
export const docId = (url: string): string => hash(slash(url).toLowerCase().replace(/^https?:\/\/(www\.)?/, ''));
const wordsOf = (list: Section[]): number => list.flatMap((s) => s.blocks).reduce((n, b) => n + weight(b), 0);
const hashOf = (list: Section[]): string => hash(list.map((s) => `${s.path.join('/')}\n${s.blocks.map(plain).join('\n')}`).join('\n'));

/** The name of the docs: the words that the titles of many pages share, like "… - The Rust Programming Language". */
function nameOf(named: string[], sites: string[], first: string): string {
  const seen = new Map<string, number>();
  for (const t of named) for (const p of new Set(t.split(/\s+[|\-–—·•:]\s+/).map((x) => x.trim()).filter((x) => x.length > 1))) seen.set(p, (seen.get(p) ?? 0) + 1);
  const best = [...seen].sort((a, b) => b[1] - a[1])[0];
  if (named.length > 3 && best && best[1] > named.length * 0.6) return best[0];
  const site = sites.find(Boolean);
  return named.length > 3 && site ? site : first;
}
/** Lines that stand on many pages, like "Was this page helpful?", teach nothing. */
function repeated(pages: Section[][]): Set<string> {
  const seen = new Map<string, number>();
  for (const p of pages) for (const k of new Set(p.flatMap((s) => s.blocks).filter((b) => b.kind !== 'code' && weight(b) < 60).map(plain))) seen.set(k, (seen.get(k) ?? 0) + 1);
  return new Set([...seen].filter(([, n]) => n >= Math.max(4, pages.length * 0.25)).map(([k]) => k));
}

export interface Source { link?: string; file?: { name: string; data: Uint8Array } }
const idOf = ({ found }: Opened): string => docId(found.from === 'one page' ? found.url : found.scope);
/**
 * Finds out what stands behind the link. Docs that we have open at once, without a look at their website. If they are older than a day, go() reads what has changed, and until then everybody learns from the saved ones.
 * allow: is called before new docs are read, and may throw.
 */
export async function begin(store: Store, source: Source, allow?: () => Promise<void> | void): Promise<{ id: string; go?: () => Promise<void> }> {
  const address = source.file ? undefined : link(source.link ?? '').href;
  const known = source.file ? hash(source.file.data) : await store.docOf(address!);
  const saved = known === undefined ? undefined : await store.doc(known);
  if (saved?.state === 'ready') {
    if (source.file || Date.now() - saved.checked < FRESH) return { id: saved.id };
    // One page alone may have become whole docs in the meantime. That is worth a look.
    if (saved.from !== 'one page') return { id: saved.id, go: () => refresh(store, saved) };
  }
  await allow?.();
  const opened: Opened = source.file ? await openFile(source.file.data, source.file.name) : await openLink(address!);
  const { found } = opened;
  const id = source.file ? hash(source.file.data) : idOf(opened);
  if (address) await store.saveLink(address, id);
  const old = await store.doc(id);
  if (old?.state === 'ready') return Date.now() - old.checked < FRESH ? { id } : { id, go: () => refresh(store, old, opened) };
  // Somebody else has started it a moment ago.
  if (old?.state === 'reading' && Date.now() - old.checked < 120_000) return { id };
  const before = new Map((await store.pages(id)).map((p) => [p.url, p]));
  const pages = pagesOf(opened, before);
  await store.saveDoc({ id, url: found.url, title: old?.title ?? found.title, from: found.from, state: 'reading', total: pages.length, done: 0, checked: Date.now(), ...leftOut(opened) });
  await store.keepPages(id, pages.map((p) => p.url));
  await store.savePages(id, pages);
  return { id, go: () => finish(store, id, pages, opened, before.size > 0).catch(async (e: Error) => {
    const doc = (await store.doc(id))!;
    await store.saveDoc({ ...doc, state: 'failed', note: e instanceof Refused ? e.message : 'Something went wrong while reading these docs.' });
    if (!(e instanceof Refused)) throw e;
  }) };
}

function pagesOf({ found }: Opened, before: Map<string, PageRow>): PageRow[] {
  return found.ways.slice(0, MOST_PAGES).map((w, nr) => {
    const was = before.get(w.url);
    return { gaps: [], words: 0, ...(was ?? {}), url: w.url, nr, depth: w.depth, title: was?.title ?? w.title, state: 'todo', ...(w.group ? { group: w.group } : {}), ...(w.md ? { md: w.md } : {}) };
  });
}
function leftOut({ found }: Opened): { note?: string } {
  const left = found.ways.length - MOST_PAGES;
  return left > 0 ? { note: `${left} pages were left out: these docs have more than ${MOST_PAGES} pages.` } : {};
}

/** Reads what has changed since the last time. Nobody has to wait for it: the saved docs stay open, and if something goes wrong they stay as they are. */
async function refresh(store: Store, old: DocRow, opened?: Opened): Promise<void> {
  const now = Date.now();
  if (!(await store.claim(old.id, old.checked, now))) return;
  try {
    const next = opened ?? (await openLink(old.url));
    if (idOf(next) !== old.id) throw new Refused('Something else stands behind this link now.');
    const before = new Map((await store.pages(old.id)).map((p) => [p.url, p]));
    const pages = pagesOf(next, before);
    await finish(store, old.id, pages, next, true, before);
  } catch (e) {
    console.error(`docs: ${old.url} could not be refreshed`, e instanceof Refused ? e.message : e);
    await store.claim(old.id, now, now - FRESH + SOON);
  }
}

/** saved: the pages as they are now, if somebody is learning from them in the meantime. */
async function finish(store: Store, id: string, pages: PageRow[], { found, ready }: Opened, again: boolean, saved?: Map<string, PageRow>): Promise<void> {
  const fresh = new Map<string, Doc>();
  const todo = [...pages];
  const work = async (): Promise<void> => {
    for (let p = todo.shift(); p; p = todo.shift()) {
      // The menu still links to it, so a page that cannot be read for a moment is not gone.
      const was = saved?.get(p.url);
      const back = was?.state === 'ready' ? { ...was, nr: p.nr, depth: p.depth } : undefined;
      try {
        const doc = ready.find((d) => d.page.url === p.url) ?? (await readPage(p, again && p.hash ? p : undefined, found.find));
        if (doc === 'same') p.state = 'ready';
        else if (!doc) Object.assign(p, back ?? { state: 'failed', note: 'The menu links to this page, but it is not there.' });
        else if (!doc.page.sections.length) p.state = 'empty';
        else {
          fresh.set(p.url, doc);
          Object.assign(p, { state: 'ready', title: doc.page.title || p.title, gaps: doc.gaps, etag: doc.etag, modified: doc.modified });
          delete p.note;
        }
      } catch (e) {
        Object.assign(p, back ?? { state: 'failed', note: e instanceof Refused ? e.message : 'This page could not be read.' });
        if (!(e instanceof Refused)) console.error(`docs: ${p.url}`, e);
      }
      if (!saved) await store.step(id);
    }
  };
  await Promise.all(Array.from({ length: HANDS }, work));
  if (!pages.some((p) => p.state === 'ready')) throw new Refused(pages.find((p) => p.note)?.note ?? 'There is no text on these pages. They may be drawn only in the browser. Save them as a PDF and upload that.');

  if (saved) {
    // A website that suddenly has only a small part of its text is broken, or shows us something else.
    const now = new Set(pages.filter((p) => p.state === 'ready').map((p) => p.url));
    const old = [...saved.values()].filter((p) => p.state === 'ready');
    const lost = old.filter((p) => !now.has(p.url)).length;
    if (lost > old.length / 2) throw new Refused(`${lost} of ${old.length} pages are gone.`);
    await store.keepPages(id, pages.map((p) => p.url));
  }
  const many = fresh.size > 5;
  const noise = many ? repeated([...fresh.values()].map((d) => d.page.sections)) : new Set(await store.noise(id));
  if (many) await store.saveNoise(id, [...noise]);
  const known = new Map<string, string>();
  for (const p of pages) {
    const doc = fresh.get(p.url);
    if (!doc) continue;
    const sections = doc.page.sections.map((s) => ({ ...s, blocks: s.blocks.filter((b) => b.kind === 'code' || !noise.has(plain(b))) })).filter((s) => s.blocks.length);
    const sum = hashOf(sections);
    Object.assign(p, { words: wordsOf(sections), hash: sum });
    // The same text under two addresses is learned once.
    if (known.has(sum) && sections.length) {
      Object.assign(p, { state: 'empty', note: `Same text as ${known.get(sum)}` });
      await store.saveSections(id, p.url, []);
      continue;
    }
    known.set(sum, p.url);
    await store.saveSections(id, p.url, sections);
  }
  // "What is Neo4j? - Getting Started": the end that most titles share is the name of the docs, not of the page.
  const tail = (t: string): string => /\s[|\-–—·•]\s[^|–—·•]+$/.exec(t)?.[0] ?? '';
  const tails = new Map<string, number>();
  for (const p of pages) if (tail(p.title)) tails.set(tail(p.title), (tails.get(tail(p.title)) ?? 0) + 1);
  const [end, often] = [...tails].sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
  if (often > Math.max(3, pages.length * 0.5)) for (const p of pages) if (p.title.endsWith(end)) p.title = p.title.slice(0, -end.length);
  await store.savePages(id, pages);
  const doc = (await store.doc(id))!;
  const named = [...fresh.values()];
  const title = found.name || (again && !named.length) ? found.name ?? doc.title : nameOf(named.map((d) => d.named).filter(Boolean), named.map((d) => d.site ?? ''), doc.title);
  await remap(store, id);
  await store.index(id);
  const { note: _, ...rest } = doc;
  await store.saveDoc({ ...rest, ...leftOut({ found, ready }), title, state: 'ready', total: pages.length, done: pages.length, checked: Date.now() });
}

/** Makes the map again from what is kept. Needs no internet. */
export async function remap(store: Store, id: string): Promise<void> {
  const { chapters, lessons } = makeMap(id, await store.pages(id), await store.sections(id));
  await store.saveMap(id, chapters, lessons);
}
