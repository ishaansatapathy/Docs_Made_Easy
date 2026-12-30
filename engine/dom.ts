// A page as a small tree. Built with limits, because anybody can paste a link to a page made to choke a parser.
import { parse, parseFragment, type DefaultTreeAdapterTypes as T } from 'parse5';
import { Refused } from './net';

export interface El { tag: string; attrs: Record<string, string>; kids: Node[]; up?: El; /** What stands somewhere inside it, see BIT. */ holds: number }
export type Node = El | string;
export const isEl = (n: Node | undefined): n is El => typeof n === 'object';

export const BLOCK = new Set(['address', 'article', 'aside', 'blockquote', 'center', 'dd', 'details', 'div', 'dl', 'dt', 'fieldset', 'figcaption', 'figure', 'footer', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'li', 'main', 'ol', 'p', 'pre', 'section', 'summary', 'table', 'ul', 'img', 'picture']);
export const BIT = { block: 1, pre: 2, list: 4, table: 8, head: 16, img: 32, link: 64 } as const;
const own = (tag: string): number => (BLOCK.has(tag) ? BIT.block : 0) | (tag === 'pre' ? BIT.pre : tag === 'ul' || tag === 'ol' ? BIT.list : tag === 'table' ? BIT.table : /^h[1-6]$/.test(tag) ? BIT.head : tag === 'img' ? BIT.img : tag === 'a' ? BIT.link : 0);

/** Real pages are rarely deeper than 40. What is deeper than this moves up, its text is not lost. */
const DEEPEST = 100;
const MOST = 400_000;

export function tree(html: string, part = false): El {
  const root: El = { tag: 'root', attrs: {}, kids: [], holds: 0 };
  const from = part ? parseFragment(html, { scriptingEnabled: false }) : parse(html, { scriptingEnabled: false });
  const todo: [T.ChildNode[], El, number][] = [[from.childNodes, root, 0]];
  const made: El[] = [root];
  let n = 0;
  for (let job = todo.pop(); job; job = todo.pop()) {
    const [nodes, into, depth] = job;
    for (const x of nodes) {
      if (++n > MOST) throw new Refused('This page is too big to read.');
      if (x.nodeName === '#text') into.kids.push((x as T.TextNode).value);
      else if ('tagName' in x) {
        const el: El = { tag: x.tagName.toLowerCase(), attrs: Object.fromEntries(x.attrs.map((a) => [a.name.toLowerCase(), a.value])), kids: [], up: into, holds: 0 };
        into.kids.push(el);
        made.push(el);
        const kids = 'content' in x ? (x as T.Template).content.childNodes : x.childNodes;
        todo.push([kids, depth < DEEPEST ? el : into, depth < DEEPEST ? depth + 1 : depth]);
      }
    }
  }
  sum(made);
  return root;
}
/** Children come after their parents in the list, so one pass from the end is enough. */
function sum(list: El[]): void {
  for (const el of list) el.holds = 0;
  for (let i = list.length - 1; i > 0; i--) list[i]!.up!.holds |= list[i]!.holds | own(list[i]!.tag);
}

/** Every element inside, in the order of the page. */
export function all(el: El, test: (e: El) => unknown = () => true): El[] {
  const out: El[] = [];
  const walk = (e: El): void => {
    for (const k of e.kids) {
      if (!isEl(k)) continue;
      if (test(k)) out.push(k);
      walk(k);
    }
  };
  walk(el);
  return out;
}
export function first(el: El, test: (e: El) => unknown): El | undefined {
  for (const k of el.kids) {
    if (!isEl(k)) continue;
    const hit = test(k) ? k : first(k, test);
    if (hit) return hit;
  }
  return undefined;
}
export const children = (el: El, ...tags: string[]): El[] => el.kids.filter((k): k is El => isEl(k) && tags.includes(k.tag));
export function closest(el: El | undefined, test: (e: El) => unknown): El | undefined {
  for (let e = el; e; e = e.up) if (test(e)) return e;
  return undefined;
}
export const textOf = (n: Node): string => (isEl(n) ? n.kids.map(textOf).join('') : n);
/** Class and id, to guess what something is. */
export const looks = (el: El): string => `${el.attrs.class ?? ''} ${el.attrs.id ?? ''}`;
/** Takes things out of the tree. */
export function drop(root: El, test: (e: El) => unknown): void {
  const walk = (e: El): void => {
    e.kids = e.kids.filter((k) => !isEl(k) || !test(k));
    e.kids.forEach((k) => isEl(k) && walk(k));
  };
  walk(root);
  sum([root, ...all(root)]);
}
