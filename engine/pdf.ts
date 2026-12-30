// Turns a PDF into sections: headings by the outline or by the size of the letters, code by its font.
import { getDocumentProxy } from 'unpdf';
import { Refused } from './net';
import { tidy } from './html';
import type { Block, Page, Section } from './types';

interface Line { text: string; x: number; y: number; size: number; mono: boolean; bold: boolean; page: number; top: number; width: number }
const norm = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const BULLET = /^\s*[•●◦▪‣∙·*–-]\s+/;
const NUMBER = /^\s*(\(?\d{1,2}[.)]|\(?[a-z][.)])\s+/;

export async function readPdf(data: Uint8Array, url: string, name = 'PDF'): Promise<{ page: Page; pages: number }> {
  let doc;
  try {
    doc = await getDocumentProxy(new Uint8Array(data), { disableFontFace: true, fontExtraProperties: true, verbosity: 0 });
  } catch (e) {
    throw new Refused(/password/i.test(String(e)) ? 'This PDF is locked with a password.' : 'This PDF cannot be opened.');
  }
  if (doc.numPages > 1500) throw new Refused('This PDF has more than 1,500 pages. Split it first.');
  const lines: Line[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const height = page.getViewport({ scale: 1 }).height;
    // Reading what is drawn loads the real names of the fonts: "Bold", "Mono".
    await page.getOperatorList().catch(() => undefined);
    const { items, styles } = await page.getTextContent();
    const fonts = new Map<string, { mono: boolean; bold: boolean }>();
    const font = (id: string): { mono: boolean; bold: boolean } => {
      const known = fonts.get(id);
      if (known) return known;
      let real: { name?: string; isMonospace?: boolean; widths?: number[] } | undefined;
      try {
        real = page.commonObjs.get(id) as typeof real;
      } catch {
        // Not loaded.
      }
      const name = real?.name ?? '';
      // In a font for code every letter is equally wide.
      const widths = Object.values(real?.widths ?? {}).filter((w) => w > 0);
      const even = widths.length > 20 && widths.filter((w) => w === widths[0]).length > widths.length * 0.95;
      const f = { mono: even || !!real?.isMonospace || styles[id]?.fontFamily === 'monospace' || /mono|courier|consol|menlo|monaco|cmtt|sftt|lmtt|code|typewriter|hack|iosevka/i.test(name), bold: /bold|black|heavy|demi|-medi\b|cmbx|sfbx/i.test(name) };
      fonts.set(id, f);
      return f;
    };
    let now: (Line & { end: number; chars: number; monoChars: number; boldChars: number }) | undefined;
    const close = (): void => {
      if (now && now.text.trim()) lines.push({ ...now, text: now.text.replace(/\s+$/, ''), mono: now.monoChars > now.chars * 0.7, bold: now.boldChars > now.chars * 0.8, width: now.end - now.x });
      now = undefined;
    };
    for (const it of items) {
      if (!('str' in it)) continue;
      const [a, b, , , x, y] = it.transform as number[];
      // Text that stands on its side is no text to read.
      if (Math.abs(b!) > Math.abs(a!)) continue;
      const size = Math.hypot(a!, b!) || it.height;
      const f = font(it.fontName);
      const same = now && Math.abs(now.y - y!) < Math.max(now.size, size) * 0.4 && x! >= now.end - size * 2;
      if (!same && it.str.trim()) close();
      if (!now) {
        if (!it.str.trim()) continue;
        now = { text: '', x: x!, y: y!, size, mono: f.mono, bold: f.bold, page: n, top: height - y!, width: 0, end: x!, chars: 0, monoChars: 0, boldChars: 0 };
      }
      const gap = x! - now.end;
      const wide = f.mono ? (it.width / Math.max(1, it.str.length)) || size * 0.6 : size * 0.25;
      if (now.text && gap > (f.mono ? wide * 0.6 : size * 0.15) && !now.text.endsWith(' ') && !it.str.startsWith(' ')) now.text += f.mono ? ' '.repeat(Math.max(1, Math.round(gap / wide))) : ' ';
      now.text += it.str;
      now.end = x! + it.width;
      const count = it.str.trim().length;
      now.chars += count;
      now.monoChars += f.mono ? count : 0;
      now.boldChars += f.bold ? count : 0;
      if (count > 1) now.size = Math.max(now.size, size);
      if (it.hasEOL) close();
    }
    close();
    page.cleanup();
  }
  const chars = lines.reduce((n, l) => n + l.text.length, 0);
  // Some papers are written in one typewriter font from start to end. That is no code.
  if (lines.reduce((n, l) => n + (l.mono ? l.text.length : 0), 0) > chars * 0.8) lines.forEach((l) => (l.mono = false));
  if (chars < doc.numPages * 40) throw new Refused('This PDF has pictures of text, no real text. It needs text recognition first.');

  // What stands at the edge of many pages with the same words is no part of the text.
  const often = new Map<string, Set<number>>();
  const key = (l: Line): string => l.text.replace(/\d+/g, '#').trim().toLowerCase();
  const heights = new Map<number, number>();
  lines.forEach((l) => heights.set(l.page, Math.max(heights.get(l.page) ?? 0, l.top)));
  const edge = (l: Line): boolean => l.top < 75 || l.top > heights.get(l.page)! - 40;
  for (const l of lines) if (edge(l)) (often.get(key(l)) ?? often.set(key(l), new Set()).get(key(l))!).add(l.page);
  const many = Math.max(3, doc.numPages * 0.08);
  const kept = lines.filter((l) => !(edge(l) && ((often.get(key(l))?.size ?? 0) >= many || /^\s*(page\s*)?[\divxlc]+(\s*(\/|of)\s*\d+)?\s*$/i.test(l.text))));

  const sizes = new Map<number, number>();
  for (const l of kept) if (!l.mono) sizes.set(Math.round(l.size * 2) / 2, (sizes.get(Math.round(l.size * 2) / 2) ?? 0) + l.text.length);
  const body = [...sizes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 10;
  /** The headings that the file itself lists, in their order. The same words may stand there twice. */
  const outline: { key: string; level: number }[] = [];
  type Out = { title: string; items?: Out[] };
  const bareTitle = (t: string): string => t.replace(/^((chapter|part|appendix)\s+)?([\dIVX]+(\.\d+)*|[A-Z](\.\d+)*)[.:]?\s+(?=\p{L}{2})/iu, '');
  const read = (list: Out[] | null, level: number): void => (list ?? []).forEach((o) => {
    if (norm(o.title)) outline.push({ key: norm(bareTitle(o.title)), level });
    read(o.items ?? [], level + 1);
  });
  read((await doc.getOutline().catch(() => null)) as Out[] | null, 1);
  const big = [...sizes.keys()].filter((s) => s >= body * 1.12).sort((a, b) => b - a);
  // The printed table of contents is a map, no text to learn: lines that end with dots and a page number, or headings with one.
  const names = new Set(outline.map((o) => o.key));
  const points = (l: Line): boolean => /(\.{4,}|(\. ){4,}).{0,6}\d+\s*$/.test(l.text) || (/\s\d+$/.test(l.text) && names.has(norm(bareTitle(l.text.replace(/\s\d+$/, '').trim()))));
  const map = new Set<Line>();
  for (let p = 1; p <= Math.min(60, doc.numPages); p++) {
    const own = kept.filter((l) => l.page === p);
    const at = own.flatMap((l, i) => (points(l) ? [i] : []));
    if (at.length > 5) own.slice(Math.max(0, at[0]! - 2), at.at(-1)! + 2).forEach((l) => (points(l) || /\s\d+$/.test(l.text) || /^(table of )?contents$/i.test(l.text.trim())) && map.add(l));
  }
  let at = 0;
  let open = '';
  const level = (l: Line): number | undefined => {
    const t = l.text.trim();
    if (l.mono || t.length > 130 || !/\p{L}{2}/u.test(t) || BULLET.test(t) || /\.{4,}|(\. ){4,}/.test(t)) return undefined;
    if (outline.length > 3) {
      if (!l.bold && l.size <= body * 1.04) return undefined;
      const keys = [norm(t), norm(bareTitle(t))];
      // A long heading may go on in the next line, so its beginning is enough.
      const j = outline.findIndex((o, i) => i >= at && i < at + 40 && (keys.includes(o.key) || (keys[1]!.length > 12 && o.key.startsWith(keys[1]!))));
      if (j < 0) return undefined;
      at = j + 1;
      open = outline[j]!.key.slice(outline[j]!.key.startsWith(keys[1]!) ? keys[1]!.length : keys[0]!.length);
      return outline[j]!.level;
    }
    if (/[.,;:]$/.test(t) && !/^\d/.test(t)) return undefined;
    const numbered = /^(\d+(?:\.\d+)*)\.?\s+\p{Lu}/u.exec(t)?.[1];
    if (l.size >= body * 1.12) return numbered ? numbered.split('.').length : Math.min(4, big.indexOf(Math.round(l.size * 2) / 2) + 1 || 4);
    return l.bold && t.length < 80 ? (numbered ? numbered.split('.').length : 5) : undefined;
  };

  const start: Section = { path: [], blocks: [] };
  const out: Section[] = [start];
  const heads: { level: number; text: string }[] = [];
  let now = start;
  let para: { text: string; last: Line } | undefined;
  let code: Line[] = [];
  let items: string[] = [];
  let numbered = false;
  const add = (b: Block): void => void now.blocks.push(b);
  const endPara = (): void => {
    const text = tidy(para?.text ?? '');
    para = undefined;
    if (/[\p{L}\p{N}]/u.test(text)) add({ kind: 'text', text });
  };
  const endList = (): void => {
    if (items.length) add({ kind: 'list', items: items.map(tidy), ...(numbered ? { numbered: true } : {}) });
    items = [];
  };
  const endCode = (): void => {
    if (code.length === 1 && code[0]!.text.length < 4) para = { text: code[0]!.text, last: code[0]! };
    else if (code.length) {
      const left = Math.min(...code.map((l) => l.x));
      const wide = code.reduce((n, l) => n + l.width, 0) / Math.max(1, code.reduce((n, l) => n + l.text.length, 0)) || 6;
      add({ kind: 'code', text: code.map((l) => ' '.repeat(Math.max(0, Math.round((l.x - left) / wide))) + l.text).join('\n') });
    }
    code = [];
  };
  const join = (a: string, b: string): string => (/\p{Ll}-$/u.test(a) && /^\p{Ll}/u.test(b) ? a.slice(0, -1) + b : `${a} ${b}`);
  let last: Line | undefined;
  let lastLevel: number | undefined;
  for (const l of kept) {
    if (map.has(l)) continue;
    // The rest of a heading from the line before.
    const more = !!open && now !== start && !now.blocks.length && !!norm(l.text) && open.startsWith(norm(l.text));
    if (more) {
      open = open.slice(norm(l.text).length);
      heads.at(-1)!.text = `${heads.at(-1)!.text} ${tidy(l.text)}`;
      now.path = heads.map((h) => h.text);
      last = l;
      continue;
    }
    const lv = level(l);
    const far = !last || last.page !== l.page || Math.abs(l.top - last.top) > Math.max(l.size, last.size) * 1.75 || l.top < last.top - 5;
    if (lv !== undefined) {
      endPara();
      endCode();
      endList();
      // A long heading goes on in the next line.
      if (lastLevel === lv && last && !far && Math.abs(last.size - l.size) < 0.6 && !now.blocks.length && now !== start && outline.length <= 3) {
        heads.at(-1)!.text = join(heads.at(-1)!.text, l.text.trim());
        now.path = heads.map((h) => h.text);
      } else {
        while (heads.length && heads.at(-1)!.level >= lv) heads.pop();
        heads.push({ level: lv, text: tidy(l.text).replace(/^(\d+(\.\d+)*\.?|[A-Z]\.)\s+(?=\p{L})/u, '') });
        now = { path: heads.map((h) => h.text), anchor: `page=${l.page}`, blocks: [] };
        out.push(now);
      }
    } else if (l.mono) {
      endPara();
      endList();
      if (code.length && far && last && last.page === l.page && Math.abs(l.top - last.top) > l.size * 3.2) endCode();
      else if (code.length && far && last?.page === l.page) code.push({ ...l, text: '', width: 0 });
      code.push(l);
    } else {
      endCode();
      const bullet = BULLET.test(l.text) || (NUMBER.test(l.text) && (items.length > 0 || /^\s*\(?(1|a)[.)]/.test(l.text)));
      if (bullet) {
        endPara();
        if (!items.length) numbered = !BULLET.test(l.text);
        items.push(l.text.replace(BULLET, '').replace(NUMBER, ''));
      } else if (items.length && !far) items.push(join(items.pop()!, l.text.trim()));
      else {
        endList();
        // A sentence that does not end on this page goes on at the top of the next one.
        const goes = para && (!far || (last!.page !== l.page && !/[.!?:]["”)]?$/.test(para.text)));
        if (para && goes && Math.abs(para.last.size - l.size) < 1.6) para = { text: join(para.text, l.text.trim()), last: l };
        else {
          endPara();
          para = { text: l.text.trim(), last: l };
        }
      }
    }
    last = l;
    lastLevel = lv;
  }
  endPara();
  endCode();
  endList();
  const info = ((await doc.getMetadata().catch(() => undefined))?.info ?? {}) as { Title?: string };
  // Without a title in the file, the biggest words on its first pages are the title.
  const front = kept.filter((l) => l.page <= 2 && l.size > body * 1.25 && /\p{L}{2}/u.test(l.text));
  const most = Math.max(0, ...front.map((l) => l.size));
  const cover = tidy(front.filter((l) => l.size > most * 0.97 && l.page === front.find((f) => f.size === most)!.page).map((l) => l.text).join(' '));
  const title = tidy(info.Title && !/\.(docx?|tex|indd|dvi)$|^untitled|^microsoft word/i.test(info.Title) ? info.Title : '') || (cover.length < 120 ? cover : '') || out.find((s) => s.path.length)?.path[0] || name.replace(/\.pdf$/i, '');
  const contents = /^(table of )?contents$|^(references|bibliography|index|acknowledge?ments?)$/i;
  return { page: { url, title, sections: out.filter((s) => s.blocks.length && !contents.test(s.path.at(-1) ?? '')).map((s) => (s.path.length ? s : { ...s, path: [title] })) }, pages: doc.numPages };
}
