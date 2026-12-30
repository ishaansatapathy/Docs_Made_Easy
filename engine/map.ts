// Cuts the docs into chapters and short lessons. Every block of every page ends up in exactly one place, so nothing can get lost.
import { hash, type ChapterRow, type LessonRow, type PageRow, type Ref, type SectionRow } from './store';
import { plain, weight } from './types';

/** How much of the docs one lesson takes, in words. More than MOST is cut. */
const GOOD = 330;
const MOST = 520;
const LEAST = 90;
/** Pages about the docs, not about the topic. They stay in the list, but nobody has to learn them. */
const ASIDE = /\b(contribut(e|ing|ors?)|code of conduct|licen[sc]e|changelog|release notes|sponsors?|backers|acknowledg\w*|about (this|the) (book|guide|documentation|docs)|foreword|colophon|credits|team|community|support|newsletter|glossary|index|search|404|sitemap|privacy|security policy|documentation sets?|useful development tools|editions?|how rust is made)\b/i;

interface Node { title: string; page?: PageRow; kids: Node[] }
const count = (n: Node): number => (n.page ? 1 : 0) + n.kids.reduce((s, k) => s + count(k), 0);

/** The menu of the docs as a tree: labels, pages, pages below pages. */
function tree(pages: PageRow[]): Node[] {
  const top: Node[] = [];
  let label: Node | undefined;
  let stack: { depth: number; node: Node }[] = [];
  for (const page of pages) {
    const node: Node = { title: page.title, page, kids: [] };
    if (page.group !== label?.title) {
      label = page.group ? { title: page.group, kids: [] } : undefined;
      if (label) top.push(label);
      stack = [];
    }
    while (stack.length && stack.at(-1)!.depth >= page.depth) stack.pop();
    (stack.at(-1)?.node.kids ?? label?.kids ?? top).push(node);
    stack.push({ depth: page.depth, node });
  }
  return top;
}
/** "GET STARTED" on a website is "Get started" in a list of chapters. names: how the docs themselves write a word in the middle of a title, like React. */
function calm(t: string, names: Map<string, string>): string {
  if (t.length < 5 || t !== t.toUpperCase() || !/\p{Lu}{3}/u.test(t)) return t;
  return t.split(' ').map((w, i) => names.get(w.toLowerCase()) ?? (i ? w.toLowerCase() : w.charAt(0) + w.slice(1).toLowerCase())).join(' ');
}
const pagesOf = (n: Node): PageRow[] => [...(n.page ? [n.page] : []), ...n.kids.flatMap(pagesOf)];

interface Chapter { title: string; within?: string; pages: PageRow[] }
/** Chapters that nobody has to scroll through: a very long one gives its own parts instead. */
function chapters(nodes: Node[], within?: string): Chapter[] {
  if (nodes.length === 1 && nodes[0]!.kids.length > 2) return [...(nodes[0]!.page ? [{ title: nodes[0]!.title, pages: [nodes[0]!.page], ...(within ? { within } : {}) }] : []), ...chapters(nodes[0]!.kids, nodes[0]!.title)];
  const out: Chapter[] = [];
  let loose: Chapter | undefined;
  const end = (): void => void (loose = undefined);
  for (const n of nodes) {
    const parts = n.kids.filter((k) => k.kids.length > 1);
    if (count(n) > 22 && parts.length > 1) {
      end();
      if (n.page) out.push({ title: n.title, pages: [n.page], ...(within ? { within } : {}) });
      out.push(...chapters(n.kids, n.title));
    } else if (n.kids.length) {
      end();
      out.push({ title: n.title, pages: pagesOf(n), ...(within ? { within } : {}) });
    } else if (n.page) {
      // Single pages next to each other share a chapter, as long as real chapters stand between them.
      if (within && loose) loose.pages.push(n.page);
      else {
        loose = { title: within && nodes.some((k) => k.kids.length) ? within : n.title, pages: [n.page], ...(within ? { within } : {}) };
        out.push(loose);
      }
    }
  }
  return out;
}

interface Piece { ref: Ref; words: number; section: SectionRow }
/** Cuts a long section between its blocks. Code stays with the words that lead to it. */
function pieces(s: SectionRow): Piece[] {
  const all = s.blocks.map(weight);
  const total = all.reduce((a, b) => a + b, 0);
  if (total <= MOST) return [{ ref: { section: s.id, from: 0, to: s.blocks.length }, words: total, section: s }];
  const out: Piece[] = [];
  const goal = total / Math.ceil(total / GOOD);
  let [from, words] = [0, 0];
  s.blocks.forEach((b, i) => {
    const next = s.blocks[i + 1];
    words += all[i]!;
    const left = all.slice(i + 1).reduce((a, n) => a + n, 0);
    const leads = b.kind !== 'code' && next?.kind === 'code' && words + all[i + 1]! < MOST * 1.4;
    if (next && words >= goal * 0.8 && left > LEAST && !leads) {
      out.push({ ref: { section: s.id, from, to: i + 1 }, words, section: s });
      [from, words] = [i + 1, 0];
    }
  });
  out.push({ ref: { section: s.id, from, to: s.blocks.length }, words, section: s });
  return out;
}
/** Puts pieces together to lessons: whole ideas, not too long, not too short. */
function group(list: Piece[]): Piece[][] {
  const out: Piece[][] = [];
  let now: Piece[] = [];
  let words = 0;
  const end = (): void => {
    if (now.length) out.push(now);
    [now, words] = [[], 0];
  };
  for (const p of list) {
    const other = now.length > 0 && p.section.path[1] !== now.at(-1)!.section.path[1] && p.section.path.length <= 2;
    // A new big heading begins a new lesson, if the one before is long enough to stand alone.
    if (now.length && (words + p.words > MOST || (words >= GOOD * 0.75 && other) || words >= GOOD)) end();
    now.push(p);
    words += p.words;
  }
  end();
  // A few words at the end belong to the lesson before.
  const last = out.at(-1);
  if (out.length > 1 && last!.reduce((n, p) => n + p.words, 0) < LEAST) out.splice(-2, 2, [...out.at(-2)!, ...last!]);
  return out;
}
/** Long lists of functions and options are looked up, not learned by heart. */
function kindOf(page: PageRow, list: Piece[]): LessonRow['kind'] {
  const blocks = list.flatMap((p) => p.section.blocks.slice(p.ref.from, p.ref.to));
  const words = blocks.reduce((n, b) => n + weight(b), 0) || 1;
  const tables = blocks.filter((b) => b.kind === 'table' || b.kind === 'list').reduce((n, b) => n + weight(b), 0);
  return tables / words > 0.6 || /\/(api|reference|ref)(\/|$)/i.test(new URL(page.url, 'https://x').pathname) ? 'list' : 'idea';
}
/** Headings that say nothing without the one above. */
const EMPTY = /^(note|tip|caution|warning|important|overview|introduction|example|examples|summary|description|usage|syntax|parameters|options|notes|details|basics|general|more|other|keep learning|glossary|see also|next steps?|resources|features|setup|how to use|output|result|results|conclusion|recap|arguments?|returns?|return values?|methods?|propert(y|ies)|remarks|errors?|exceptions?|signature|prerequisites|requirements)$/i;
function name(list: Piece[]): string {
  const clean = (t: string): string => t.replace(/[:.]$/, '');
  const paths = list.map((p) => p.section.path);
  const good = paths.find((p) => p.length > 1 && !EMPTY.test(clean(p.at(-1)!))) ?? paths[0]!;
  const last = clean(good.at(-1)!);
  return EMPTY.test(last) && good.length > 1 ? `${clean(good.at(-2)!)}: ${last.toLowerCase()}` : last;
}

export interface Made { chapters: ChapterRow[]; lessons: LessonRow[] }
export function makeMap(doc: string, pages: PageRow[], sections: SectionRow[]): Made {
  const byPage = new Map<string, SectionRow[]>();
  for (const s of sections) (byPage.get(s.page) ?? byPage.set(s.page, []).get(s.page)!).push(s);
  const read = pages.filter((p) => byPage.has(p.url));
  let parts = chapters(tree(read));
  // One long page: its biggest headings are the chapters.
  const single = read.length === 1 ? read[0]! : undefined;
  if (single) {
    const own = byPage.get(single.url)!;
    const level = [0, 1].find((l) => new Set(own.map((s) => s.path[l] ?? '')).size > 2) ?? 0;
    const heads = [...new Set(own.map((s) => s.path[level] ?? s.path[0]!))];
    parts = heads.map((title) => ({ title, pages: [single] }));
    if (heads.length > 1) return finish(doc, parts.map((c) => ({ ...c, lists: [{ page: single, list: own.filter((s) => (s.path[level] ?? s.path[0]) === c.title) }] })));
  }
  return finish(doc, parts.map((c) => ({ ...c, lists: c.pages.map((page) => ({ page, list: byPage.get(page.url)! })) })));
}

function finish(doc: string, parts: (Chapter & { lists: { page: PageRow; list: SectionRow[] }[] })[]): Made {
  const out: Made = { chapters: [], lessons: [] };
  let nr = 0;
  const titles = parts.flatMap((c) => c.pages.map((p) => p.title)).filter((t) => t !== t.toUpperCase());
  const small = new Set(titles.flatMap((t) => t.split(' ').filter((w) => w === w.toLowerCase())));
  const names = new Map(titles.flatMap((t) => t.split(' ').slice(1).filter((w) => /^\p{Lu}/u.test(w) && !small.has(w.toLowerCase())).map((w) => [w.toLowerCase(), w] as const)));
  for (const c of parts) {
    const chapter = out.chapters.length + 1;
    out.chapters.push({ nr: chapter, title: calm(c.title, names), ...(c.within && c.within !== c.title ? { within: calm(c.within, names) } : {}) });
    // A page with only a few words leads into the next page.
    let lead: Piece[] = [];
    c.lists.forEach(({ page, list }, i) => {
      const own = list.flatMap(pieces);
      const words = own.reduce((n, p) => n + p.words, 0);
      if (words < 110 && i < c.lists.length - 1 && !ASIDE.test(page.title)) return void (lead = [...lead, ...own]);
      const lists = group(own);
      if (lead.length) lists[0] = [...lead, ...(lists[0] ?? [])];
      lead = [];
      lists.forEach((l, part) => {
        const first = l.find((p) => p.section.page === page.url) ?? l[0]!;
        const ids = l.map((p) => `${p.ref.section}:${p.ref.from}-${p.ref.to}`).join(',');
        const path = first.section.path;
        const title = part === 0 && lists.length > 1 && path.length > 1 && list.length > 1 && l.length > 2 ? page.title : lists.length === 1 ? (parts.length > 1 && c.lists.length === 1 && path[0] !== c.title && path.length > 1 ? name(l) : page.title) : name(l);
        nr++;
        out.lessons.push({
          id: hash(`${doc}\n${ids}`), doc, chapter, nr, title: c.lists.length === 1 && lists.length === 1 ? c.title : title, page: first.section.page, part: part + 1, parts: lists.length,
          ...(first.section.anchor ? { anchor: first.section.anchor } : {}),
          // The title page of a book has names and dates on it, nothing to learn.
          kind: ASIDE.test(page.title) || ASIDE.test(c.title) || (nr === 1 && lists.length === 1 && words < 200 && parts.length > 5) ? 'aside' : kindOf(page, l), words: l.reduce((n, p) => n + p.words, 0), refs: l.map((p) => p.ref),
          hash: hash(l.map((p) => p.section.blocks.slice(p.ref.from, p.ref.to).map(plain).join('\n')).join('\n\n')),
        });
      });
    });
  }
  // The same heading twice in a row gets a number, so that one can tell them apart.
  const same = (a?: LessonRow, b?: LessonRow): boolean => !!a && !!b && a.chapter === b.chapter && a.title.replace(/ \(\d+\)$/, '') === b.title.replace(/ \(\d+\)$/, '');
  out.lessons.forEach((l, i) => {
    if (!same(out.lessons[i - 1], l)) return;
    const before = out.lessons[i - 1]!;
    const at = Number(/ \((\d+)\)$/.exec(before.title)?.[1] ?? 0);
    if (!at) before.title += ' (1)';
    l.title += ` (${(at || 1) + 1})`;
  });
  return out;
}
/** How many blocks of the docs the lessons hold. Must always be all of them. */
export function coverage(sections: SectionRow[], lessons: LessonRow[]): { blocks: number; held: number; twice: number } {
  const seen = new Map<string, number>();
  for (const l of lessons) for (const r of l.refs) for (let i = r.from; i < r.to; i++) seen.set(`${r.section}:${i}`, (seen.get(`${r.section}:${i}`) ?? 0) + 1);
  const blocks = sections.reduce((n, s) => n + s.blocks.length, 0);
  return { blocks, held: seen.size, twice: [...seen.values()].filter((n) => n > 1).length };
}
