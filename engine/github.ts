// Reads the docs inside a repository on GitHub: the files as they are, in the order of their own table of contents.
import { get, Refused, text } from './net';
import type { Map, Way } from './discover';

const API = 'https://api.github.com/repos';
const NOT = /(^|\/)(\.\w[^/]*|node_modules|vendor|tests?|__tests__|fixtures|examples?|templates?|i18n|locales?|translations?|blog|changelogs?|releases?)\/|(^|\/)(changelog|changes|history|contributing|code_of_conduct|license|security|support|authors|maintainers|governance|pull_request_template|issue_template|summary|_sidebar|_navbar|_coverpage|agents|claude|readme[._-][a-z]{2}([_-][a-z]{2,4})?)\.(md|mdx|markdown)$|\.(zh|ja|ko|fr|es|pt|ru|de|it|tr|vi|id)([_-]\w+)?\.mdx?$/i;
const HOME = /^(docs?|documentation|website|site|guides?|content|book|src|manual|handbook|tutorials?|learn|pages)$/i;
const FIRST = [/^(readme|index)\b/i, /^(introduction|intro|overview|about|what-is)/i, /^(get|getting)[-_ ]?started|^quick-?start|^start/i, /^install/i, /^(tutorials?|basics?|learn|guides?|essentials?)/i];
const SPOKEN = /^(ar|bn|cs|da|de|es|fa|fr|he|hi|hu|id|it|ja|ko|nl|pl|pt|ro|ru|sv|th|tr|uk|vi|zh|em)([-_]\w{2,4})?$/i;

/** owner/name, and a folder or file inside of it. */
export function repo(url: URL): { owner: string; name: string; ref?: string; path: string } | undefined {
  if (!/^(www\.)?github\.com$/i.test(url.hostname)) return undefined;
  const [owner, name, kind, ref, ...rest] = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  if (!owner || !name || (kind && !/^(tree|blob)$/.test(kind))) return undefined;
  return { owner, name: name.replace(/\.git$/, ''), ...(ref ? { ref } : {}), path: rest.join('/') };
}
const rank = (name: string): number => (FIRST.findIndex((r) => r.test(name)) + 1 || 9);
const order = (a: string, b: string): number => {
  const [x, y] = [a.split('/'), b.split('/')];
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if (x[i] === y[i]) continue;
    if (x[i] === undefined) return -1;
    if (y[i] === undefined) return 1;
    // A file of a folder comes before the folders inside of it.
    const [deepX, deepY] = [i < x.length - 1, i < y.length - 1];
    return rank(x[i]!) - rank(y[i]!) || Number(deepX) - Number(deepY) || x[i]!.localeCompare(y[i]!, 'en', { numeric: true });
  }
  return 0;
};
const nice = (s: string): string => {
  const t = s.replace(/\.\w+$/, '').replace(/^\d+[-_. ]+/, '').replace(/[-_]+/g, ' ').trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/** Reads the list under "nav:" of MkDocs: "- Title: file.md", "- file.md", and "- Group:" with a list below it. */
function mkdocs(file: string): { path: string; title?: string; depth: number; group?: string }[] {
  const lines = file.split(/\r?\n/);
  const start = lines.findIndex((l) => /^nav:\s*$/.test(l));
  const out: { path: string; title?: string; depth: number; group?: string }[] = [];
  const groups: { indent: number; title: string }[] = [];
  for (const line of start < 0 ? [] : lines.slice(start + 1)) {
    if (/^\S/.test(line) && !line.startsWith('-')) break;
    const m = /^(\s*)-\s+(?:("[^"]*"|'[^']*'|[^"':][^:]*?)\s*:(?:\s+|$))?(["']?)([^"'#]*)\3\s*$/.exec(line);
    if (!m) continue;
    const indent = m[1]!.length;
    while (groups.length && groups.at(-1)!.indent >= indent) groups.pop();
    const [title, path] = [(m[2] ?? '').replace(/^["']|["']$/g, '').trim(), m[4]!.trim()];
    if (/\.mdx?$/.test(path) && !/^https?:/.test(path)) {
      // A group without a name is called like its first page.
      for (const g of groups) g.title ||= nice(/(^|\/)index\.mdx?$/.test(path) ? path.split('/').at(-2) ?? '' : path.split('/').at(-1)!);
      out.push({ path, ...(title ? { title } : {}), depth: Math.max(0, groups.length - 1), ...(groups.length ? { group: groups.at(-1)!.title } : {}) });
    } else if (m[2] !== undefined && !path) groups.push({ indent, title });
  }
  return out;
}

export async function github(r: NonNullable<ReturnType<typeof repo>>, address: string): Promise<Map> {
  const ask = async (path: string): Promise<Record<string, unknown>> => {
    const got = await get(`${API}/${r.owner}/${r.name}${path}`, { most: 4e7, headers: { accept: 'application/vnd.github+json' } });
    if (got.status === 403 || got.status === 429) throw new Refused('GitHub lets us read only a few repositories per hour. Try again later.');
    if (got.status === 404) throw new Refused('This repository was not found, or it is private.');
    if (got.status !== 200) throw new Refused(`GitHub answered with ${got.status}.`);
    return JSON.parse(got.body.toString('utf8')) as Record<string, unknown>;
  };
  const about = await ask('');
  const ref = r.ref ?? String(about.default_branch);
  const files = ((await ask(`/git/trees/${encodeURIComponent(ref)}?recursive=1`)).tree as { path: string; type: string; size?: number }[]).filter((f) => f.type === 'blob' && (f.size ?? 0) < 1e6).map((f) => f.path);
  const raw = (path: string): string => `https://raw.githubusercontent.com/${r.owner}/${r.name}/${ref}/${path.split('/').map(encodeURIComponent).join('/')}`;
  const web = (path: string): string => `https://github.com/${r.owner}/${r.name}/blob/${ref}/${path}`;
  const texts = files.filter((f) => /\.(md|mdx|markdown)$/i.test(f));
  const way = (path: string, title = nice(path.split('/').at(-1)!), depth = 0, group?: string): Way => ({ url: web(path), md: raw(path), title: /^(readme|index)$/i.test(title) ? nice(path.split('/').at(-2) ?? r.name) : title, depth, ...(group ? { group } : {}) });
  /** Code that a page takes from another file. The name in the page is relative to a folder that only the docs know, so the end of the path decides. */
  const find = (name: string, page: string): string | undefined => {
    const own = page.split('/').slice(0, -1);
    const [ups, rest] = [name.match(/\.\.\//g)?.length ?? 0, name.replace(/^(\.{0,2}\/)+/, '')];
    const near = [...own.slice(0, own.length - ups), rest].join('/');
    if (files.includes(near)) return raw(near);
    const fits = files.filter((f) => f === rest || f.endsWith(`/${rest}`)).sort((a, b) => a.length - b.length)[0];
    return fits && raw(fits);
  };
  const result = (ways: Way[], from: Map['from'] = 'menu'): Map => ({ title: nice(r.name), name: nice(r.name), url: address, scope: `https://github.com/${r.owner}/${r.name}/${r.path}`, from, ways, find: (name, page) => find(name, page.split(`/blob/${ref}/`)[1] ?? '') });

  if (texts.includes(r.path)) return result([way(r.path)], 'one page');
  const within = texts.filter((f) => !r.path || f.startsWith(`${r.path}/`));
  // The menu of MkDocs stands in its settings.
  const settings = files.filter((f) => /(^|\/)mkdocs\.ya?ml$/.test(f) && (!r.path || r.path.startsWith(f.replace(/[^/]*$/, '')) || f.startsWith(r.path))).sort((a, b) => b.split('/').length - a.split('/').length || a.length - b.length)[0];
  const menu = settings ? mkdocs((await text(raw(settings))) ?? '') : [];
  if (menu.length > 2) {
    const home = settings!.replace(/[^/]*$/, '');
    const ways = menu.flatMap((m): Way[] => {
      const file = [`${home}docs/${m.path}`, `${home}${m.path}`].find((f) => files.includes(f)) ?? files.find((f) => f.startsWith(home) && f.endsWith(`/${m.path}`));
      return file ? [way(file, m.title ?? undefined, m.depth, m.group)] : [];
    });
    if (ways.length > 2) return result(ways);
  }
  // A table of contents, as mdBook, GitBook and docsify keep it.
  const table = files.filter((f) => /(^|\/)(SUMMARY|_sidebar)\.md$/.test(f) && (!r.path || f.startsWith(r.path)) && !NOT.test(f.replace(/[^/]*$/, 'x.md'))).sort((a, b) => a.split('/').length - b.split('/').length)[0];
  if (table) {
    const ways: Way[] = [];
    let group: string | undefined;
    for (const line of ((await text(raw(table))) ?? '').split('\n')) {
      const head = /^#{1,4}\s+(.+)/.exec(line);
      if (head && !/^(summary|table of contents)$/i.test(head[1]!.trim())) group = head[1]!.trim();
      const item = /^(\s*)(?:[-*+]\s+)?\[([^\]]+)\]\(<?([^)>\s]+)/.exec(line);
      if (!item || /^https?:/.test(item[3]!)) continue;
      const path = new URL(item[3]!.replace(/^\//, ''), `https://x/${table}`).pathname.slice(1);
      const file = [path, `${path}.md`, `${path}/README.md`].map(decodeURIComponent).find((f) => files.includes(f));
      if (file && !ways.some((w) => w.url === web(file))) ways.push(way(file, item[2]!.replace(/`/g, ''), Math.floor(item[1]!.replace(/\t/g, '    ').length / 2), group));
    }
    if (ways.length > 2) return result(ways);
  }
  // Otherwise the folders decide. In a repository of code only the folders for docs count.
  const good = within.filter((f) => !NOT.test(f) && !f.split('/').slice(0, -1).some((p) => SPOKEN.test(p)));
  const homes = good.filter((f) => f.split('/').slice(0, -1).some((p) => HOME.test(p)));
  const chosen = r.path ? good : homes.length > 2 ? [...good.filter((f) => /^readme\.mdx?$/i.test(f)), ...homes] : good.filter((f) => f.split('/').length < 3);
  if (!chosen.length) throw new Refused('There are no docs in this repository.');
  const top = chosen.map((f) => f.split('/').slice(0, -1)).reduce((a, b) => a.slice(0, a.findIndex((p, i) => p !== b[i]) + 1 ? a.findIndex((p, i) => p !== b[i]) : a.length));
  const base = homes.length > 2 && !r.path ? homes.map((f) => f.split('/').slice(0, -1)).reduce((a, b) => a.filter((p, i) => p === b[i])) : top;
  return result([...new Set(chosen)].sort(order).slice(0, 1500).map((f) => {
    const inner = f.split('/').slice(f.startsWith(base.join('/')) ? base.length : 0);
    return way(f, undefined, Math.max(0, inner.length - 2), inner.length > 1 ? nice(inner[0]!) : undefined);
  }), chosen.length > 1 ? 'menu' : 'one page');
}
