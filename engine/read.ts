// Reads one page in the best form there is: Markdown from the authors first, then the page of the website.
import { github, repo } from './github';
import { discover, type Map as Found, type Way } from './discover';
import { readHtml } from './html';
import { includes, readMarkdown } from './markdown';
import { get, link, Refused, type Got } from './net';
import { readPdf } from './pdf';
import { weight, type Page } from './types';

export interface Doc { page: Page; named: string; site?: string; etag?: string; modified?: string; /** Code of the docs that could not be found. */ gaps: string[] }
const isHtml = (r: Got): boolean => r.type.includes('html') || /^\s*(<!--[\s\S]*?-->\s*)*<(!doctype|html)/i.test(r.body.subarray(0, 400).toString());
const isPdf = (r: Got): boolean => r.type.includes('pdf') || r.body.subarray(0, 5).toString() === '%PDF-';
const isText = (r: Got): boolean => /text\/(plain|markdown|x-markdown)|octet-stream/.test(r.type) || /\.(md|mdx|markdown|txt)$/i.test(new URL(r.url).pathname);
const WAITING = /^(loading|please wait|you need to enable javascript|enable javascript|just a moment)/i;
const size = (p: Page): number => p.sections.flatMap((s) => s.blocks).reduce((n, b) => n + weight(b), 0);

async function markdown(r: Got, url: string, find?: Found['find']): Promise<Doc> {
  const source = r.body.toString('utf8');
  const files = new Map<string, string>();
  await Promise.all(includes(source).slice(0, 80).map(async (name) => {
    if (/^[a-z]+:|\0/i.test(name)) return;
    // Files outside of a repository on GitHub cannot be known by their name alone.
    const from = find ? find(name, url) : new URL(name.replace(/^\/+/, ''), r.url).href;
    const got = from && new URL(from).origin === new URL(r.url).origin ? await get(from, { most: 1e6, tries: 1 }).catch(() => undefined) : undefined;
    if (got?.status === 200 && !isHtml(got)) files.set(name, got.body.toString('utf8'));
  }));
  const gaps: string[] = [];
  return { page: readMarkdown(source, url, files, gaps), named: '', gaps: [...new Set(gaps)], ...(r.etag ? { etag: r.etag } : {}), ...(r.modified ? { modified: r.modified } : {}) };
}

/** known: what the server said the last time. "same" means that nothing changed since then. */
export async function readPage(way: Way, known?: { etag?: string; modified?: string }, find?: Found['find']): Promise<Doc | 'same' | undefined> {
  const headers = { ...(known?.etag ? { 'if-none-match': known.etag } : {}), ...(known?.modified ? { 'if-modified-since': known.modified } : {}) };
  if (way.md) {
    const r = await get(way.md, { headers });
    if (r.status === 304) return 'same';
    if (r.status === 200 && !isHtml(r)) return markdown(r, way.url, find);
  }
  const r = await get(way.url, { headers: { ...headers, accept: 'text/markdown,text/html;q=0.9,application/xhtml+xml;q=0.9,*/*;q=0.1' } });
  if (r.status === 304) return 'same';
  if (r.status !== 200 || isPdf(r)) return undefined;
  if (!isHtml(r)) return isText(r) ? markdown(r, way.url) : undefined;
  const { page, named, site } = readHtml(r.body.toString('utf8'), r.url);
  // Some websites draw their text only in the browser. Many of them have it as a file too.
  if (size(page) < 25 || WAITING.test(page.sections[0]?.blocks[0]?.kind === 'text' ? page.sections[0].blocks[0].text : '')) {
    const twin = await get(`${r.url.replace(/\/$|\.html?$/, '')}.md`, { tries: 1 }).catch(() => undefined);
    if (twin?.status === 200 && !isHtml(twin) && isText(twin)) return markdown(twin, way.url);
  }
  return { page: { ...page, url: way.url }, named, gaps: [], ...(site ? { site } : {}), ...(r.etag ? { etag: r.etag } : {}), ...(r.modified ? { modified: r.modified } : {}) };
}

export interface Opened { found: Found; /** Pages that are read already. */ ready: Doc[] }
/** A file that the reader uploads. */
export async function openFile(data: Uint8Array, name: string): Promise<Opened> {
  const url = `file:///${encodeURIComponent(name)}`;
  const one = (page: Page): Opened => ({ found: { title: page.title, url, scope: url, from: 'one page', ways: [{ url, title: page.title, depth: 0 }] }, ready: [{ page, named: '', gaps: [] }] });
  if (Buffer.from(data.subarray(0, 5)).toString() === '%PDF-') return one((await readPdf(data, url, name)).page);
  const source = Buffer.from(data).toString('utf8');
  if (source.includes('\0')) throw new Refused('This kind of file cannot be read. PDF, Markdown, text and HTML work.');
  if (/\.html?$/i.test(name) || /^\s*<(!doctype|html)/i.test(source)) return one(readHtml(source, 'https://file.invalid/').page);
  const gaps: string[] = [];
  const page = readMarkdown(source, url, new Map(), gaps);
  const opened = one({ ...page, title: page.title || name.replace(/\.\w+$/, '') });
  opened.ready[0]!.gaps = gaps;
  return opened;
}
/** Any link: docs, one article, a repository on GitHub, a PDF. */
export async function openLink(address: string): Promise<Opened> {
  const url = link(address);
  const code = repo(url);
  if (code) return { found: await github(code, url.href), ready: [] };
  const r = await get(url.href, { most: 6e7 });
  const host = new URL(r.url).hostname;
  if ([401, 403, 429].includes(r.status)) throw new Refused(`${host} does not let us read this page. Save it as a PDF and upload that.`);
  if (r.status >= 400) throw new Refused(`This page was not found (${r.status}).`);
  if (isPdf(r)) return withUrl(await openFile(r.body, decodeURIComponent(new URL(r.url).pathname.split('/').at(-1) || host)), r.url);
  if (!isHtml(r)) {
    if (!isText(r)) throw new Refused('This kind of file cannot be read.');
    const doc = await markdown(r, r.url);
    // Some docs give Markdown to every program. Then only their lists of pages can show the way to the others.
    if (!/\.\w{2,8}$/.test(new URL(r.url).pathname)) return { found: await discover({ page: doc.page, menu: { kind: 'site', links: [], self: false }, named: '', words: size(doc.page) }, r.url), ready: [doc] };
    return { found: { title: doc.page.title || host, url: r.url, scope: r.url, from: 'one page', ways: [{ url: r.url, title: doc.page.title, depth: 0 }] }, ready: [doc] };
  }
  const { origin } = new URL(r.url);
  return { found: await discover(readHtml(r.body.toString('utf8'), r.url, (l) => new URL(l).origin === origin), r.url), ready: [] };
}
const withUrl = (o: Opened, url: string): Opened => ({ found: { ...o.found, url, scope: url, ways: o.found.ways.map((w) => ({ ...w, url })) }, ready: o.ready.map((d) => ({ ...d, page: { ...d.page, url } })) });
