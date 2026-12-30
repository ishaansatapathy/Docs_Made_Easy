// Turns a page of any docs site into clean sections, and finds the menu of the docs.
import { all, BIT, BLOCK, children, closest, drop, first, isEl, looks, textOf, tree, type El, type Node } from './dom';
import { weight, type Block, type MenuLink, type Page, type Section } from './types';

/** Never part of what a page teaches. */
const JUNK_TAG = new Set(['script', 'style', 'template', 'svg', 'iframe', 'form', 'button', 'input', 'select', 'textarea', 'dialog', 'canvas', 'video', 'audio', 'nav', 'footer', 'noscript', 'head']);
const JUNK_ROLE = new Set(['navigation', 'search', 'banner', 'contentinfo']);
const JUNK_NAME = new Set([
  'sr-only', 'visually-hidden', 'visuallyhidden', 'screen-reader-text', 'headerlink', 'hash-link', 'header-anchor', 'anchorjs-link', 'breadcrumb', 'breadcrumbs', 'pagination', 'pager', 'prev-next', 'nav-wrapper', 'nav-chapters', 'edit-page', 'edit-this-page', 'editthispage', 'theme-edit-this-page', 'last-updated', 'feedback', 'page-feedback', 'toc', 'table-of-contents', 'on-this-page', 'toctree-wrapper', 'menu-title', 'menu-bar', 'page-toc', 'sidebar', 'announcement', 'banner',
  'linenos', 'lineno', 'linenumber', 'line-numbers-rows', 'gutter', 'copy', 'copybtn', 'copy-button', 'clipboard', 'boring', 'cookie', 'cookie-banner', 'ads', 'advert', 'carbon', 'share', 'social', 'newsletter', 'version-switcher', 'language-switcher', 'skip-link', 'badge-row',
]);
/** What is hidden is mostly a tab that nobody has opened yet, so its text counts. Small hidden things are parts of the website. */
const isHidden = (e: El): boolean => 'hidden' in e.attrs && (/^(dialog|tooltip|menu|listbox|alert|status)$/.test(e.attrs.role ?? '') || textOf(e).trim().length < 40);
const isJunk = (e: El): boolean => JUNK_TAG.has(e.tag) || JUNK_ROLE.has(e.attrs.role ?? '') || isHidden(e) || looks(e).toLowerCase().split(/\s+/).some((n) => JUNK_NAME.has(n));
const NOTE = /\b(admonition|callout|alert|note|tip|warning|caution|important|info-?box|danger|hint|notice)\b/i;

/** "4.2 Data types" becomes "Data types". The numbers of our own chapters would not fit to it. */
export const numberless = (s: string): string => s.replace(/^\d+(\.\d+)*\.?\s+(?=\p{L})/u, '');
const isNote = (e: El): boolean => /^(div|aside|section|p)$/.test(e.tag) && NOTE.test(e.attrs.class ?? '') && textOf(e).length < 1500;
const WORD = /^(note|notes|tip|tips|warning|caution|important|info|information|danger|hint|notice|attention|see also)[:!]?$/i;

export const tidy = (s: string): string => s.replace(/[\u00ad\u200b-\u200d\ufeff]/g, '').replace(/\s+/g, ' ').replace(/\s+([,.;:!?)])(?=\s|$)/g, '$1').trim();

/** The words inside something. Names of code keep their backticks. */
export function inline(nodes: Node[]): string {
  const walk = (n: Node): string => {
    if (!isEl(n)) return n;
    if (n.tag === 'script' || n.tag === 'style' || n.tag === 'img') return '';
    if (n.tag === 'br') return ' ';
    const inner = n.kids.map(walk).join('');
    if (/^(code|kbd|samp|tt)$/.test(n.tag)) return inner.trim() && !inner.includes('`') ? `\`${inner.trim()}\`` : inner;
    if (n.tag === 'sup') return /^\s*[\d[\]*†]+\s*$/.test(inner) ? '' : `^${inner}`;
    return BLOCK.has(n.tag) || n.tag === 'td' || n.tag === 'th' ? ` ${inner} ` : inner;
  };
  return tidy(nodes.map(walk).join(''));
}

const LANG = /(?:^|[\s"])(?:language|lang|highlight-source|highlight|brush:|sourceCode|src)[-_ ]?([a-z][\w+#.]*)/gi;
const NOT_LANG = new Set(['text', 'plain', 'plaintext', 'none', 'default', 'highlight', 'code', 'wrapper', 'block', 'container', 'source']);
/** Code exactly as it stands in the docs. Lines that the docs hide from the reader stay hidden. */
function code(el: El): Block | undefined {
  const walk = (n: Node): string => {
    if (!isEl(n)) return n;
    if (n.tag === 'br') return '\n';
    const inner = n.kids.map(walk).join('');
    // Some highlighters put every line into a block of its own, without a line break.
    return (n.tag === 'div' || n.tag === 'p' || (n.tag === 'span' && 'data-line' in n.attrs)) && inner && !inner.endsWith('\n') ? `${inner}\n` : inner;
  };
  const text = walk(el).replace(/\r/g, '').replace(/\u00a0/g, ' ').replace(/[\u200b\ufeff]/g, '').replace(/[ \t]+$/gm, '').replace(/^\n+|\s+$/g, '');
  if (!text.trim()) return undefined;
  let [lang, file] = ['', ''];
  let up = 0;
  for (let e: El | undefined = first(el, (x) => x.tag === 'code') ?? el; e && up < 5; e = e.up, up++) {
    // Around several pieces of code a name says nothing about this one.
    if (up > 1 && all(e, (x) => x.tag === 'pre').length > 1) break;
    lang ||= e.attrs['data-lang'] || e.attrs['data-language'] || '';
    for (const m of looks(e).matchAll(LANG)) if (!lang && !NOT_LANG.has(m[1]!.toLowerCase())) lang = m[1]!;
    file ||= e.attrs['data-title'] || e.attrs['data-filename'] || '';
  }
  return { kind: 'code', text, ...(lang && !NOT_LANG.has(lang.toLowerCase()) ? { lang: lang.toLowerCase() } : {}), ...(file && file.length < 60 ? { file } : {}) };
}

/** Goes through the content once, from top to bottom. */
export function sectionsOf(root: El): Section[] {
  const out: Section[] = [];
  const heads: { level: number; text: string }[] = [];
  const start: Section = { path: [], blocks: [] };
  let now = start;
  let run: Node[] = [];
  const add = (b: Block | undefined): void => void (b && now.blocks.push(b));
  const flush = (kind: 'text' | 'note' = 'text'): void => {
    const text = inline(run);
    run = [];
    if (/[\p{L}\p{N}]/u.test(text)) add({ kind, text });
  };
  const head = (el: El): void => {
    const text = numberless(inline(el.kids).replace(/^[#¶§]\s*|\s*[#¶§]$/g, ''));
    if (!text) return;
    const level = Number(el.tag[1]);
    while (heads.length && heads.at(-1)!.level >= level) heads.pop();
    heads.push({ level, text });
    const inner = first(el, (x) => x.attrs.id || (x.tag === 'a' && x.attrs.name));
    const around = el.up && /^(section|div)$/.test(el.up.tag) && children(el.up, 'h1', 'h2', 'h3', 'h4', 'h5', 'h6').length === 1 ? el.up.attrs.id : undefined;
    const anchor = el.attrs.id || inner?.attrs.id || inner?.attrs.name || around;
    now = { path: heads.map((h) => h.text), blocks: [], ...(anchor ? { anchor } : {}) };
    out.push(now);
  };
  /** The heading of a box, like "Caution", is no heading of the page. */
  const label = (el: El): void => {
    run = el.kids;
    if (WORD.test(inline(run))) run = [];
    else flush('note');
  };
  /** A list, with the lists inside it. Code between the points stays code. */
  const list = (el: El): void => {
    const numbered = el.tag === 'ol';
    let items: string[] = [];
    let count = Number(el.attrs.start) || 1;
    const close = (): void => {
      if (items.length) add({ kind: 'list', items, ...(numbered ? { numbered } : {}) });
      items = [];
    };
    const point = (li: El, deep: number): void => {
      const own: Node[] = [];
      const lists: El[] = [];
      const codes: El[] = [];
      const split = (n: Node): void => {
        if (!isEl(n)) own.push(n);
        else if (n.tag === 'ul' || n.tag === 'ol') lists.push(n);
        else if (n.tag === 'pre') codes.push(n);
        else if (n.holds & (BIT.pre | BIT.list)) n.kids.forEach(split);
        else own.push(n);
      };
      li.kids.forEach(split);
      const text = inline(own);
      if (text) items.push(`${'  '.repeat(deep)}${text}`);
      if (codes.length) {
        if (numbered && !deep && items.length === 1) add({ kind: 'text', text: `${count}. ${items.pop()}` });
        close();
        codes.forEach((c) => add(code(c)));
      }
      if (!deep) count++;
      lists.forEach((l) => children(l, 'li').forEach((x) => point(x, deep + 1)));
    };
    children(el, 'li').forEach((li) => point(li, 0));
    close();
  };
  const table = (el: El): void => {
    // Code with line numbers is often a table. The last column is the code.
    if (el.holds & BIT.pre) return add(code(all(el, (x) => x.tag === 'pre').at(-1)!));
    const rows = all(el, (x) => x.tag === 'tr').map((tr) => children(tr, 'td', 'th').map((c) => inline(c.kids))).filter((r) => r.some(Boolean));
    if (rows.length > 1 && rows.some((r) => r.length > 1)) add({ kind: 'table', rows });
    else rows.flat().filter(Boolean).forEach((text) => add({ kind: 'text', text }));
  };
  const terms = (el: El): void => {
    const items: string[] = [];
    const close = (): void => void (items.length && add({ kind: 'list', items: items.splice(0) }));
    const pair = (x: El): void => {
      if (x.tag === 'dt') items.push(inline(x.kids));
      else if (x.tag === 'dd' && items.length && !(x.holds & (BIT.pre | BIT.list | BIT.table))) items.push(`${items.pop()}: ${inline(x.kids)}`);
      else if (x.tag === 'div') x.kids.forEach((k) => isEl(k) && pair(k));
      else {
        close();
        walk(x);
      }
    };
    el.kids.forEach((k) => isEl(k) && pair(k));
    close();
  };
  /** Every tab begins with its name: "Windows", "macOS", "npm". */
  const tabs = (el: El): void => {
    const names = children(el, 'x-tab').map((t) => t.attrs.name ?? '');
    const panels = el.kids.filter((k): k is El => isEl(k) && k.tag !== 'x-tab');
    panels.forEach((p, i) => {
      if (names[i] && panels.length === names.length) add({ kind: 'text', text: names[i]! });
      walk(p);
      flush();
    });
  };
  const walk = (n: Node): void => {
    if (!isEl(n)) return void run.push(n);
    if (!BLOCK.has(n.tag) && !(n.holds & BIT.block)) return void run.push(n);
    flush();
    if (/^h[1-6]$/.test(n.tag)) return closest(n.up, isNote) ? label(n) : head(n);
    if (n.tag === 'pre') return add(code(n));
    if (n.tag === 'ul' || n.tag === 'ol') return list(n);
    if (n.tag === 'table') return table(n);
    if (n.tag === 'dl') return terms(n);
    if (n.tag === 'div' && children(n, 'x-tab').length) return tabs(n);
    if (n.tag === 'img') {
      const alt = tidy(n.attrs.alt ?? '');
      return alt.split(' ').length > 2 ? add({ kind: 'image', text: alt, src: n.attrs.src ?? '' }) : undefined;
    }
    const simple = !(n.holds & (BIT.pre | BIT.list | BIT.table));
    if (simple && (n.tag === 'blockquote' || isNote(n))) {
      run = n.kids;
      return flush('note');
    }
    if (n.tag === 'p' && simple && !(n.holds & (BIT.img | BIT.head))) {
      run = n.kids;
      return flush();
    }
    n.kids.forEach(walk);
    flush();
  };
  root.kids.forEach(walk);
  flush();
  // What stands above the first heading belongs to the page itself.
  return [start, ...out].filter((s) => s.blocks.length);
}

const FAMILY = [/^(js|cjs|mjs|jsx|ts|tsx|mts|cts|javascript|typescript|node)$/, /^(sh|bash|shell|zsh|console|powershell|cmd|npm|terminal)$/];
const INSTALL = /^\s*(\$\s*)?(npm|npx|yarn|pnpm|pnpx|bun|bunx|deno)\s/;
/** Two pieces of code after each other that say the same thing: JavaScript and TypeScript, npm and yarn. */
function sameCode(a: { text: string; lang?: string }, b: { text: string; lang?: string }): boolean {
  if (a.text === b.text || (INSTALL.test(a.text) && INSTALL.test(b.text) && a.text.split('\n').length === b.text.split('\n').length)) return true;
  if (!FAMILY[0]!.test(a.lang ?? '') || !FAMILY[0]!.test(b.lang ?? '') || a.lang === b.lang) return false;
  const [x, y] = [a.text, b.text].map((t) => new Set(t.match(/[\p{L}\p{N}_$]{2,}/gu) ?? []));
  return [...x!].filter((w) => y!.has(w)).length > Math.min(x!.size, y!.size) * 0.6;
}
/** Facts about the page, not about the topic: "Level: beginner", "Last updated: …". */
const FACT = /^(type|level|authors?|products?|topics?|published|updated|last (verified|updated|modified)|estimated time|reading time|verified|tags|category|difficulty|duration|time)\s*:/i;
/** The name on a tab or a copy button next to code says nothing. */
const LABEL = /^(javascript|typescript|js|ts|jsx|tsx|cjs|mjs|esm|es modules?|commonjs|bash|shell|sh|zsh|console|terminal|output|python|java|go|rust|c#|c\+\+|php|ruby|kotlin|swift|sql|json|yaml|toml|html|css|npm|yarn|pnpm|bun|copy|copied!?|copy code|copy to clipboard|get started|read more|learn more)$/i;
export function calm(blocks: Block[]): Block[] {
  const out: Block[] = [];
  blocks.forEach((b, i) => {
    const next = blocks[i + 1];
    const before = out.at(-1);
    if (b.kind === 'code' && before?.kind === 'code' && sameCode(before, b)) return void (before.also ??= []).push({ text: b.text, ...(b.lang ? { lang: b.lang } : {}) });
    if (b.kind === 'list' && b.items.filter((x) => FACT.test(x)).length > Math.max(2, b.items.length / 2)) return;
    if (b.kind === 'text' && LABEL.test(b.text) && (blocks[i - 1]?.kind === 'code' || next?.kind === 'code' || b.text.length < 14)) return;
    // The name of the file belongs to the code below it.
    const file = b.kind === 'text' && next?.kind === 'code' ? /^(?:file(?:name)?:\s*)?`?((?:[\w@.-]+\/)*[\w@.-]+\.\w{1,5})`?:?$/i.exec(b.text)?.[1] : undefined;
    if (file) next!.kind === 'code' && (next.file ??= file);
    else out.push(b);
  });
  return out;
}

/** The part of the page that holds the text: down from the body, as long as one child has nearly everything. */
function main(body: El): El {
  const size = new Map<El, number>();
  const count = (n: Node, inLink: boolean): number => {
    if (!isEl(n)) return n.trim().length * (inLink ? -0.6 : 1);
    const sum = n.kids.reduce((s, c) => s + count(c, inLink || n.tag === 'a'), 0);
    size.set(n, sum);
    return sum;
  };
  count(body, false);
  const said = [first(body, (e) => e.tag === 'main' || e.attrs.role === 'main'), first(body, (e) => e.tag === 'article')].find((e) => e && size.get(e)! > size.get(body)! * 0.4);
  let at = said ?? body;
  for (;;) {
    const kids = at.kids.filter(isEl).sort((a, b) => size.get(b)! - size.get(a)!);
    const best = kids[0];
    if (!best || !/^(div|main|article|section|body|table|tbody|tr|td|span|center|html|[a-z]+-[a-z-]+)$/.test(best.tag)) return at;
    // Only lists of links may stay behind, no sentences.
    const rest = at.kids.reduce((n, k) => n + Math.max(0, isEl(k) ? size.get(k)! : k.trim().length), 0) - Math.max(0, size.get(best)!);
    if (rest > (said ? 60 : 200)) return at;
    at = best;
  }
}

const FILE = /\.(png|jpe?g|gif|svg|webp|ico|zip|gz|tgz|tar|exe|dmg|msi|deb|rpm|mp4|mp3|woff2?|css|js|mjs|json|xml|rss|atom|ya?ml|wasm|epub)$/i;
/** The link without what does not change the page. Nothing if it is no page. */
export function pageLink(href: string, base: string): string | undefined {
  try {
    const url = new URL(href, base);
    if (!/^https?:$/.test(url.protocol) || FILE.test(url.pathname)) return undefined;
    url.hash = '';
    url.search = '';
    url.pathname = url.pathname.replace(/\/index(\.html?)?\/?$/, '/');
    return url.href;
  } catch {
    return undefined;
  }
}

const BOX = /^(nav|aside|ul|ol|details)$/;
const NAMED = /sidebar|menu|toc|nav|tree/i;
/** The bar at the top of a website, the same on every page. */
const TOP = /header|drawer|topbar|top-bar|navbar|masthead|global/i;
const parts = (url: string): string[] => new URL(url).pathname.split('/').filter(Boolean);

/** The same page often has several addresses: with .html, with /index, with a version. This is what they share. */
export const samePage = (url: string): string => url.replace(/[?#].*$/, '').replace(/(\/index)?(\.x?html?)?\/?$/i, '').replace(/\/(v?\d+(\.\d+)*(\.?x)?|latest|current|stable)(?=\/)/gi, '').toLowerCase();

/** kind: menu = a real menu, list = the text of the page is a list of links itself, site = only the bar of the whole website. */
export interface Menu { kind: 'menu' | 'list' | 'site'; links: MenuLink[]; /** The page itself is in it. */ self: boolean }
/** The list of links on the page that looks most like the menu of these docs. inside: does a link belong to them? */
function menuOf(root: El, base: string, inside: (url: string) => boolean): Menu {
  const here = pageLink(base, base);
  const folder = parts(base.replace(/[^/]*$/, ''));
  /** 1 = lives in the same folder as this page, 0 = another part of the website. */
  const near = (url: string): number => {
    const p = parts(url);
    let n = 0;
    while (n < folder.length && p[n] === folder[n]) n++;
    return folder.length ? n / folder.length : 1;
  };
  /** A link to a place on this page is no link of the menu. A bare "#" is how some menus mark the page you are on. */
  const target = (a: El): string | undefined => {
    const href = a.attrs.href!;
    if (/^#./.test(href) || !/[\p{L}\p{N}]/u.test(textOf(a))) return undefined;
    const url = pageLink(href, base);
    return url && inside(url) ? url : undefined;
  };
  const linksIn = (el: El): [El, string][] => all(el, (e) => e.tag === 'a' && e.attrs.href).map((a) => [a, target(a)] as const).filter((x): x is [El, string] => !!x[1]);
  /** The link begins its line, as in a list of pages. Links in the middle of a sentence do not count. */
  const alone = (a: El): boolean => {
    const box = closest(a.up, (e) => BLOCK.has(e.tag) || e.tag === 'td');
    const [whole, own] = [box ? textOf(box).trim() : '', textOf(a).trim()];
    return !!box && whole.startsWith(own) && (box.tag !== 'p' || own.length > whole.length / 2);
  };
  let best: { el: El; score: number; kind: Menu['kind']; only?: Set<El> } | undefined;
  const consider = (el: El, links: [El, string][], kind: Menu['kind'], score: number): void => {
    const urls = [...new Set(links.map((l) => l[1]))];
    if (urls.length < 4) return;
    const close = urls.reduce((n, u) => n + near(u), 0) / urls.length;
    const top = kind === 'menu' && !!closest(el, (e) => e.tag === 'header' || e.attrs.role === 'banner' || TOP.test(looks(e)));
    const total = score * urls.length * (0.2 + 0.8 * close) * (kind === 'menu' && here && urls.includes(here) ? 2 : 1) * (top ? 0.5 : 1);
    // Of two boxes with the same links the inner one is the menu.
    if (!best || total >= best.score) best = { el, score: total, kind: top && close < 0.5 ? 'site' : kind, ...(kind === 'list' ? { only: new Set(links.map((l) => l[0])) } : {}) };
  };
  const text = first(root, (e) => e.tag === 'main' || e.attrs.role === 'main') ?? first(root, (e) => e.tag === 'article');
  // A box of links below a long text leads to other texts. The menu of docs stands beside the text or before it.
  const below = new Set<El>();
  let read = 0;
  const count = (e: El): void => {
    if (read > 4000) below.add(e);
    for (const k of e.kids) if (isEl(k)) count(k);
    else if (closest(e, (x) => x.tag === 'p')) read += k.trim().length;
  };
  if (text) count(text);
  for (const el of all(root, (e) => !below.has(e) && e.holds & BIT.link && (BOX.test(e.tag) || e.attrs.role === 'navigation' || NAMED.test(looks(e))) && !/\b(breadcrumb|pagination|footer|language|locale|version|on-?this-?page)/i.test(looks(e)))) {
    const links = linksIn(el);
    const long = textOf(el).replace(/\s+/g, ' ').trim().length || 1;
    consider(el, links, 'menu', Math.min(1, (links.reduce((n, [a]) => n + textOf(a).trim().length, 0) / long) * 1.4) * (/sidebar|menu|toc|tree/i.test(looks(el)) || /^(nav|aside)$/.test(el.tag) ? 1.25 : 1));
  }
  if (text) consider(text, linksIn(text).filter(([a]) => alone(a)), 'list', 0.9);
  if (!best) return { kind: 'site', links: [], self: false };

  const { el: box, kind, only } = best;
  const out: MenuLink[] = [];
  const seen = new Set<string>();
  const group: string[] = [];
  const walk = (el: El, depth: number): void => {
    if (el.tag === 'a' && el.attrs.href) {
      const url = !only || only.has(el) ? target(el) : undefined;
      const title = url ? numberless(inline(el.kids)) : '';
      if (!url || !title || seen.has(url)) return;
      seen.add(url);
      const above = group.slice(0, depth + 1).filter(Boolean).at(-1);
      out.push({ url, title, depth, ...(above ? { group: above } : {}) });
      return;
    }
    // A label without a link names what comes after it.
    if (!(el.holds & BIT.link)) {
      const label = (only ? /^(h[1-6]|summary)$/ : /^(h[1-6]|summary|button|p|span|strong|div|label|li)$/).test(el.tag) ? inline(el.kids).replace(/\s*[#¶§]$/, '') : '';
      if (label && label.length < 60 && /\p{L}/u.test(label)) {
        group.length = Math.min(group.length, depth);
        group[depth] = label;
      }
      return;
    }
    const deeper = !only && (el.tag === 'ul' || el.tag === 'ol' || el.tag === 'details') && el !== box ? depth + 1 : depth;
    el.kids.forEach((k) => isEl(k) && walk(k, deeper));
    if (deeper > depth) group.length = Math.min(group.length, deeper);
  };
  walk(box, 0);
  const low = Math.min(...out.map((l) => l.depth));
  return { kind, links: out.map((l) => ({ ...l, depth: l.depth - low })), self: !!here && out.some((l) => samePage(l.url) === samePage(here)) };
}

/** Puts the names of tabs next to what the tabs hold, because the buttons with the names are thrown away. */
function nameTabs(root: El): void {
  for (const bar of all(root, (e) => e.attrs.role === 'tablist')) {
    const names = all(bar, (e) => e.attrs.role === 'tab').map((t) => tidy(textOf(t)));
    if (names.length < 2) continue;
    // The panels are the next group of as many elements as there are names.
    for (let box = bar.up, up = 0; box && up < 3; box = box.up, up++) {
      const isPanel = (e: El): boolean => e.attrs.role === 'tabpanel' || /tab[-_a-z]*(panel|content|pane)/i.test(`${looks(e)} ${Object.keys(e.attrs).join(' ')}`);
      const own = all(box, (e) => isPanel(e) && !closest(e.up, (x) => x !== box && isPanel(x)) && !closest(e, (x) => x === bar));
      const groups = [own, ...all(box, (e) => e !== bar && !closest(e, (x) => x === bar)).map((e) => e.kids.filter(isEl).filter((k) => k.tag !== 'script'))];
      const panels = groups.find((g) => g.length === names.length && g.every((p) => /^(div|section|pre|li|figure|[a-z]+-[a-z-]+)$/.test(p.tag)));
      if (!panels) continue;
      const parent = panels[0]!.up!;
      if (panels.some((p) => p.up !== parent)) break;
      const at = parent.kids.indexOf(panels[0]!);
      const holder: El = { tag: 'div', attrs: {}, kids: [], up: parent, holds: 0 };
      holder.kids = [...names.map((name): El => ({ tag: 'x-tab', attrs: { name }, kids: [], up: holder, holds: 0 })), ...panels];
      parent.kids = parent.kids.filter((k) => !panels.includes(k as El));
      parent.kids.splice(at, 0, holder);
      panels.forEach((p) => {
        p.up = holder;
        delete p.attrs.hidden;
      });
      break;
    }
  }
}

export interface Read { page: Page; menu: Menu; language?: string; toc?: string; /** The name the browser shows, and the name of the website. */ named: string; site?: string; /** How many words the page itself has. */ words: number; /** It has a page before or after it, as in a book. */ series?: true }
const bare = (t: string): string => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const NONE: Menu = { kind: 'site', links: [], self: false };

/** Reads one page. inside: which links belong to these docs. Without it the menu is not looked for. */
export function readHtml(html: string, url: string, inside?: (url: string) => boolean): Read {
  const root = tree(html);
  const menu = inside ? menuOf(root, url, inside) : NONE;
  const toc = first(root, (e) => e.tag === 'iframe' && /toc\.html$/.test(e.attrs.src ?? ''))?.attrs.src;
  const language = first(root, (e) => e.tag === 'html')?.attrs.lang;
  const meta = (name: string): string => tidy(first(root, (e) => e.tag === 'meta' && e.attrs.property === name)?.attrs.content ?? '');
  const [shared, site, whole] = [meta('og:title'), meta('og:site_name'), tidy(textOf(first(root, (e) => e.tag === 'title') ?? ''))];
  const all1 = all(root, (e) => e.tag === 'h1' && !!textOf(e).trim());
  const series = !!first(root, (e) => (e.tag === 'link' || e.tag === 'a') && (/\b(next|prev|previous|up)\b/.test(e.attrs.rel ?? '') || /^[npu]$/.test(e.attrs.accesskey ?? '')));
  nameTabs(root);
  drop(root, (e) => isJunk(e) || (e.tag === 'header' && !closest(e.up, (x) => x.tag === 'main' || x.tag === 'article')) || (e.tag === 'aside' && !NOTE.test(looks(e))));
  const body = main(first(root, (e) => e.tag === 'body') ?? root);
  const sections = sectionsOf(body);
  // Of several big headings the title is the one that the browser shows as well. It may stand next to the text instead of in it.
  const own = all(body, (e) => e.tag === 'h1' && !!textOf(e).trim());
  const browser = bare(`${whole || shared}`);
  const top = first(body, (e) => /^h[1-6]$/.test(e.tag) && !!textOf(e).trim());
  const at = (h: El): number => (bare(textOf(h)) ? browser.indexOf(bare(textOf(h))) : -1);
  const h1 = [...own, ...(top ? [top] : []), ...all1].filter((h) => at(h) >= 0).sort((a, b) => at(a) - at(b))[0];
  const named = whole || shared;
  const title = numberless((h1 && inline(h1.kids).replace(/\s*[#¶§]$/, '')) || named.split(/\s[|\-–—·:]\s/)[0] || (own[0] && inline(own[0].kids)) || sections[0]?.path[0] || parts(url).at(-1) || url);
  const clean = sections.map((s) => ({ ...s, path: s.path.length ? s.path : [title], blocks: calm(s.blocks) })).filter((s) => s.blocks.length);
  return { page: { url, title, sections: clean }, menu, named, words: clean.flatMap((s) => s.blocks).reduce((n, b) => n + weight(b), 0), ...(site ? { site } : {}), ...(series ? { series } : {}), ...(language ? { language } : {}), ...(toc ? { toc: new URL(toc, url).href } : {}) };
}
