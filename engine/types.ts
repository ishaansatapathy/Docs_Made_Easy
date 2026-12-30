/** A piece of the docs that belongs together. Code stays exactly as it is in the docs. */
export type Block =
  | { kind: 'text' | 'note'; text: string }
  /** also: the same code once more in other clothes, like TypeScript next to JavaScript or yarn next to npm. */
  | { kind: 'code'; text: string; lang?: string; file?: string; also?: { text: string; lang?: string }[] }
  | { kind: 'list'; items: string[]; numbered?: boolean }
  | { kind: 'table'; rows: string[][] }
  | { kind: 'image'; text: string; src: string };
/** Everything under one heading. path: the headings above it and its own. */
export interface Section { path: string[]; anchor?: string; blocks: Block[] }
/** One page of the docs, clean and in order. */
export interface Page { url: string; title: string; sections: Section[] }
/** A link in the menu of the docs. depth: how far it is indented, group: the label it stands under. */
export interface MenuLink { url: string; title: string; depth: number; group?: string }

const words = (s: string): number => s.split(/\s+/).filter(Boolean).length;
/** How much there is to teach in a block. A line of code counts like six words. */
export function weight(b: Block): number {
  if (b.kind === 'code') return b.text.split('\n').filter((l) => l.trim()).length * 6;
  if (b.kind === 'list') return words(b.items.join(' '));
  if (b.kind === 'table') return words(b.rows.flat().join(' '));
  return b.kind === 'image' ? 0 : words(b.text);
}
/** A block as plain text, for reading, searching and comparing. */
export function plain(b: Block): string {
  if (b.kind === 'list') return b.items.map((x, i) => `${b.numbered ? `${i + 1}.` : '-'} ${x}`).join('\n');
  return b.kind === 'table' ? b.rows.map((r) => r.join(' | ')).join('\n') : b.text;
}
