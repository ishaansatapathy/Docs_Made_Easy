// Finds every page of the docs behind a link, in the order in which the authors teach them.
import { pageLink, readHtml, type Menu, type Read, samePage } from './html';
import { link, robots, text } from './net';
import type { MenuLink } from './types';

export interface Way extends MenuLink { /** The same page as plain Markdown, if the docs offer it. */ md?: string }
export interface Map {
  title: string;
  /** The name that the docs give themselves in their list for machines. */
  name?: string;
  url: string;
  /** Everything that belongs to these docs begins with this. */
  scope: string;
  from: 'menu' | 'llms.txt' | 'sitemap' | 'one page';
  ways: Way[];
  /** Where a file lies that a page takes code from. */
  find?: (name: string, page: string) => string | undefined;
}

/** Pages that nobody learns from. */
const SKIP = /\/(blog|news|press|careers?|jobs|about|contact|legal|privacy|terms|cookies?|licen[sc]e|login|log-in|signin|sign-in|signup|sign-up|register|account|search|tags?|categor(y|ies)|authors?|feed|rss|print|sponsors?|donate|events?|webinars?|customers?|partners?|pricing|store|shop|cart|downloads?|404|500|genindex|modindex|py-modindex|_sources|_modules|cdn-cgi|wp-(admin|content|json|login)[^/]*)(\/|\.html?|$)|\/page\/\d+\/?$|\/(print|toc|404|searchindex)\.html$/i;
const VERSION = /^(v?\d+(\.(\d+|x))*(\.x)?|\d+x|v\d+[a-z\d.-]*|next|nightly|dev|canary|beta|preview|main|master)$/i;
const SPOKEN = /^(ar|bg|bn|ca|cs|da|de|el|en|es|et|fa|fi|fr|he|hi|hr|hu|id|it|ja|jp|ka|ko|lt|lv|ms|nb|nl|no|pl|pt|ro|ru|sk|sl|sr|sv|ta|te|th|tr|uk|ur|uz|vi|zh)([-_][a-z]{2,4})?$/i;

const parts = (url: string): string[] => new URL(url).pathname.split('/').filter(Boolean);
/** The folder that most of these links share, starting from the page itself: "/learn" can be a folder too. */
function folder(links: string[], start: string): string {
  const { origin, pathname } = new URL(start);
  let at = /\.\w+$|\/$/.test(pathname) ? pathname.replace(/[^/]*$/, '') : `${pathname}/`;
  while (at !== '/' && links.filter((l) => new URL(l).pathname.startsWith(at)).length < links.length * 0.8) at = at.replace(/[^/]+\/$/, '');
  return origin + at;
}
/** Leaves out other languages and other versions of the same docs. */
function same(start: string, menu: MenuLink[], language?: string): (url: string) => boolean {
  const [mine, others] = [parts(start), menu.map((m) => parts(m.url))];
  const wordOf = (p: string[], what: RegExp): string => p.slice(0, 5).find((x) => what.test(x))?.toLowerCase() ?? '';
  // The version of the link itself, or the one that the menu uses most. Links without one always belong to the docs.
  const usual = (what: RegExp): string => {
    const own = wordOf(mine, what);
    if (own) return own;
    const count = new globalThis.Map<string, number>();
    others.map((p) => wordOf(p, what)).filter(Boolean).forEach((w) => count.set(w, (count.get(w) ?? 0) + 1));
    return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  };
  const [version, spoken] = [usual(VERSION), usual(SPOKEN)];
  const native = spoken || (language ?? 'en').toLowerCase().split(/[-_]/)[0]!;
  return (url) => {
    const p = parts(url);
    const [v, s] = [wordOf(p, VERSION), wordOf(p.slice(0, 3), SPOKEN)];
    return (!v || v === version) && (!s || s === spoken || (!spoken && s.split(/[-_]/)[0] === native));
  };
}

/** The list of pages some docs offer to AI: Markdown with a link for every page. */
export function readLlms(file: string, base: string): Way[] {
  const out: Way[] = [];
  let group: string | undefined;
  for (const line of file.split(/\r?\n/)) {
    const head = /^#{2,4}\s+(.+?)\s*#*$/.exec(line);
    if (head) group = head[1];
    const item = /^(\s*)[-*]\s+\[([^\]]+)\]\(([^)\s]+)\)/.exec(line);
    if (!item) continue;
    try {
      const url = new URL(item[3]!, base);
      const md = /\.(md|mdx)$/i.test(url.pathname) ? url.href : undefined;
      const page = pageLink(md ? md.replace(/(\/index)?\.(md|mdx)$/i, '') : url.href, base);
      // Whole docs in one file for machines are no page of the docs.
      if (/llms|\.txt$/i.test(url.pathname)) continue;
      if (page) out.push({ url: page, title: item[2]!.trim(), depth: Math.floor(item[1]!.length / 2), ...(group ? { group } : {}), ...(md ? { md } : {}) });
    } catch {
      // Not a link.
    }
  }
  return out;
}
async function sitemap(files: string[], scope: string, inside: (url: string) => boolean): Promise<string[]> {
  const todo = [...new Set(files)].slice(0, 6);
  // Big companies have hundreds of these files. The ones that name our folder come first, and it ends after a few seconds.
  const [until, path] = [Date.now() + 7000, new URL(scope).pathname.split('/').filter(Boolean)];
  const fits = (f: string): number => path.filter((p) => f.includes(p)).length;
  const done = new Set<string>();
  const out = new Set<string>();
  while (todo.length && done.size < 24 && out.size < 6000 && Date.now() < until) {
    const now = todo.sort((a, b) => fits(b) - fits(a)).splice(0, 6).filter((f) => !done.has(f));
    now.forEach((f) => done.add(f));
    for (const file of await Promise.all(now.map((f) => text(f, 2.5e7)))) {
      const locs = [...(file ?? '').matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)/gi)].map((m) => m[1]!.replaceAll('&amp;', '&'));
      if (/<sitemapindex/i.test(file ?? '')) todo.push(...locs.filter((l) => !done.has(l)).slice(0, 40));
      else locs.forEach((l) => {
        const url = URL.canParse(l) ? pageLink(l, l) : undefined;
        if (url && inside(url)) out.add(url);
      });
    }
  }
  return [...out];
}
/** "getting-started.html" becomes "Getting started". */
const nameOf = (url: string): string => {
  const last = decodeURIComponent(parts(url).at(-1) ?? new URL(url).hostname).replace(/\.\w+$/, '').replace(/^(ch)?\d+([-_]\d+)*[-_]/, '').replace(/[-_+]+/g, ' ').trim();
  return last.charAt(0).toUpperCase() + last.slice(1);
};
const slash = (url: string): string => url.replace(/\/$/, '');

/** Where docs usually begin. */
const BEGIN = /\b(get(ting)?[- ]?started|install(ing|ation)?|introduction|intro|overview|quick[- ]?start|documentation|docs|guide|learn|tutorial|manual|handbook)\b/i;
/** Home pages show only a part of the docs. A look at three of their first pages finds the full menu. */
async function better(menu: Menu, address: string, near: (url: string) => boolean): Promise<Way[]> {
  const tries = menu.links.filter((m) => slash(m.url) !== slash(address) && (BEGIN.test(m.title) || BEGIN.test(new URL(m.url).pathname))).slice(0, 3);
  const found = await Promise.all(tries.map(async (m) => {
    const html = await text(m.url);
    const got = html ? readHtml(html, m.url, near).menu : undefined;
    return got?.kind === 'menu' ? got.links : [];
  }));
  const best = found.sort((a, b) => b.length - a.length)[0] ?? [];
  if (best.length <= Math.max(6, menu.links.length * (menu.kind === 'site' ? 0.5 : 0.9))) return menu.links;
  // What only the home page has comes last.
  return menu.kind === 'site' ? best : [...best, ...menu.links.filter((m) => !best.some((x) => slash(x.url) === slash(m.url)))];
}

/** first: the page of the link, already read. */
export async function discover(first: Read, address: string): Promise<Map> {
  const { origin, pathname } = link(address);
  const rules = await robots(origin);
  const near = (url: string): boolean => new URL(url).origin === origin;
  const own = pathname === '/' ? `${origin}/` : address.replace(/[^/]*$/, '');
  let menu = first.menu;
  if (first.toc) {
    const toc = await text(first.toc);
    if (toc) menu = { ...readHtml(toc, first.toc, near).menu, kind: 'menu', self: true };
  }
  /** The page of the link is the front page of its own folder. */
  const front = pathname.endsWith('/') && menu.links.filter((m) => m.url.startsWith(own) && slash(m.url) !== slash(address)).length > 3;
  if (!first.toc && (pathname === '/' || (menu.kind !== 'menu' && front))) {
    const links = await better(menu, address, near);
    if (links !== menu.links) menu = { kind: 'menu', links, self: true };
  }
  // The bar of a website says nothing about a page that is long enough to be read by itself.
  if (menu.kind === 'site' && first.words > 700 && pathname !== '/') menu = { kind: 'site', links: [], self: false };

  const like = same(address, menu.links, first.language);
  const fits = (url: string): boolean => like(url) && !SKIP.test(new URL(url).pathname) && rules.allowed(url);
  let links = menu.links.filter((m) => fits(m.url));
  const inOwn = links.filter((m) => m.url.startsWith(own)).length;
  const scope = front && inOwn >= links.length * 0.4 ? own : folder(links.length > 3 ? links.map((m) => m.url) : [address], address);
  const inside = (url: string): boolean => url.startsWith(scope) && fits(url);
  // The front page may point to a few pages outside of its folder. The authors chose them, so they stay.
  if (menu.kind !== 'list') links = links.filter((m) => inside(m.url));

  const ways = new globalThis.Map<string, Way>();
  let name = '';
  const result = (from: Map['from']): Map => ({ title: first.page.title, ...(name && from !== 'one page' ? { name } : {}), url: address, scope: from === 'one page' ? address : scope, from, ways: [...ways.values()] });
  const alone = (): Map => {
    ways.set(slash(address), { url: address, title: first.page.title, depth: 0 });
    return result('one page');
  };
  /** A chapter from the middle of docs that have no menu: the front page of its folder knows all of them. */
  const whole = async (): Promise<Map | undefined> => {
    if (!first.series || own === address || !/\b(docs?|documentation|tutorials?|guides?|manual|handbook|book|reference|learn)\b/i.test(own)) return undefined;
    const html = await text(own);
    const found = html ? await discover(readHtml(html, own, near), own) : undefined;
    return found && found.from !== 'one page' && found.ways.some((w) => samePage(w.url) === samePage(address)) ? found : undefined;
  };
  const lists = [...new Set([`${scope}llms.txt`, `${own}llms.txt`, `${origin}/llms.txt`])];
  const files = await Promise.all(lists.map((f) => text(f)));
  const at = files.findIndex((f) => f && !/^\s*</.test(f));
  name = /^#\s+(.{2,60}?)\s*$/m.exec(files[at] ?? '')?.[1]?.replace(/\s+(documentation|docs)$/i, '') ?? '';
  // The list of a whole website often begins with a slogan. A name is short.
  if (!lists[at]?.startsWith(scope) && name.split(' ').length > 3) name = '';
  const llms = files.map((f) => (f && !/^\s*</.test(f) ? readLlms(f, `${origin}/`).filter((w) => like(w.url) && near(w.url)) : [])).sort((a, b) => b.length - a.length)[0]!;
  const is = (url: string): boolean => samePage(url) === samePage(address);
  const named = llms.some((w) => is(w.url));
  /** A long text that no menu and no list of the docs knows is an article. */
  if (first.words > 700 && pathname !== '/' && !front && (menu.kind === 'list' || !menu.self) && !named && (menu.kind !== 'list' || first.words > Math.min(1500, links.length * 60))) return (await whole()) ?? alone();

  const area = links.length > 4 || !named ? inside : (url: string): boolean => url.startsWith(folder([address], address)) && fits(url);
  const known = llms.filter((w) => area(w.url));
  const listed = await sitemap([...rules.maps, `${origin}/sitemap.xml`, `${scope}sitemap.xml`], scope, area);
  const md = new globalThis.Map(known.filter((w) => w.md).map((w) => [slash(w.url), w.md!]));

  // The menu has the order of the authors. The other lists fill in what it leaves out.
  const base = links.length >= Math.max(5, known.length * 0.4) ? links : known.length > 4 ? known : links;
  if (base.length < 5 && listed.length < 5) return (await whole()) ?? alone();
  const put = (w: Way): void => {
    const key = slash(w.url);
    if (!ways.has(key)) ways.set(key, { ...w, ...(md.has(key) ? { md: md.get(key)! } : {}) });
  };
  if (!base.some((w) => is(w.url))) put({ url: address, title: first.page.title, depth: 0 });
  base.forEach(put);
  known.forEach(put);
  // Pages that no menu names stand under the name of their folder.
  for (const url of listed) {
    const above = parts(url).slice(parts(scope).length, -1).at(-1);
    put({ url, title: nameOf(url), depth: 0, group: above ? nameOf(`${origin}/${above}`) : 'More pages' });
  }
  return result(base === links && links.length > 4 ? 'menu' : base === known && known.length > 4 ? 'llms.txt' : 'sitemap');
}

