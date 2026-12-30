// Turns Markdown (also with the extras that docs sites add to it) into clean sections.
import { marked, type Token, type Tokens } from 'marked';
import { tree } from './dom';
import { calm, sectionsOf, tidy } from './html';
import type { Block, Page, Section } from './types';

const KINDS = 'note|tip|info|warning|caution|danger|important|hint|success|error|details|question|example|abstract|pitfall|deepdive|callout|aside|admonition|alert|canary|deprecated';
const ID = '\u0001';
const OPEN = '\n\n<!--note-->\n\n';
const CLOSE = '\n\n<!--/note-->\n\n';

/** Code that stands in a file of its own, the ways mdBook, FastAPI and VitePress write it: file, then a named part or lines. */
const INCLUDE = /\{\{\s*#(?:rustdoc_)?include\s+([^\s:}]+)(?::([\w.-]*))?(?::(\d*))?\s*\}\}|\{\*\s*([^\s*]+)[^*]*\*\}|^<<<\s+(?:@\/)?([^\s{#]+)(?:#([\w-]+))?.*$/gm;
export const includes = (source: string): string[] => [...new Set([...source.matchAll(INCLUDE)].map((m) => m[1] ?? m[4] ?? m[5]!))];
/** The part of a file that an include asks for. Lines that only mark such parts are left out. */
function part(file: string, from?: string, to?: string): string {
  const lines = file.replace(/\r/g, '').split('\n');
  let cut = lines;
  if (from && /\D/.test(from)) {
    const at = lines.findIndex((l) => new RegExp(`ANCHOR:\\s*${from}\\s*$|#region\\s+${from}\\b`).test(l));
    const end = lines.findIndex((l, i) => i > at && new RegExp(`ANCHOR_END:\\s*${from}\\s*$|#endregion`).test(l));
    if (at >= 0) cut = lines.slice(at + 1, end < 0 ? undefined : end);
  } else if (from || to) cut = lines.slice((Number(from) || 1) - 1, to === undefined ? Number(from) : Number(to) || undefined);
  return cut.filter((l) => !/ANCHOR(_END)?:|#(end)?region\b/.test(l)).join('\n').replace(/^\n+|\s+$/g, '');
}
const LANGS: Record<string, string> = { rs: 'rust', py: 'python', js: 'js', ts: 'ts', go: 'go', java: 'java', sh: 'bash', md: 'markdown', yml: 'yaml' };
/** Puts the files in their places. What is missing is told, so that nobody thinks the docs were read whole. */
function fill(source: string, files: Map<string, string>, gaps: string[]): string {
  return source.replace(INCLUDE, (all, a?: string, from?: string, to?: string, b?: string, c?: string, region?: string) => {
    const name = a ?? b ?? c!;
    const file = files.get(name);
    if (file === undefined) {
      gaps.push(name);
      return a ? `(${name})` : '';
    }
    const body = part(file, from || region, to);
    return a ? body : `\`\`\`${LANGS[name.split('.').at(-1)!] ?? ''} ${name.split('/').at(-1)}\n${body}\n\`\`\``;
  });
}

/** Takes out what only the website of the docs understands. Code blocks are left alone. */
function clean(source: string): { text: string; title?: string } {
  let text = source.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
  const front = /^(---|\+\+\+)\n([\s\S]*?)\n\1[ \t]*(\n|$)/.exec(text);
  const title = front && /^title\s*[:=]\s*(.+)$/m.exec(front[2]!)?.[1]!.trim().replace(/^(["'])(.*)\1$/, '$2');
  if (front) text = text.slice(front[0].length);
  let fence = '';
  let skip = '';
  const out: string[] = [];
  for (const line of text.split('\n')) {
    const mark = /^\s*(?:[-*+]\s+|\d+[.)]\s+|>\s*)*(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      if (mark && mark[0] === fence[0] && mark.length >= fence.length && /^[\s>]*[`~]+\s*$/.test(line)) fence = '';
      out.push(line);
      continue;
    }
    if (mark) {
      fence = mark;
      out.push(line);
      continue;
    }
    // import and export of MDX, up to the line that ends them.
    if (skip) {
      if (skip === 'import' ? /['"];?\s*$/.test(line) : /^[}\])];?\s*$|^\s*$/.test(line)) skip = '';
      continue;
    }
    if (/^import\s+(["'{*]|\w+[\s,])/.test(line) && !/^import\s+\w+\s*$/.test(line)) {
      if (!/['"];?\s*$/.test(line)) skip = 'import';
      continue;
    }
    if (/^export\s+(const|default|function|let)\b/.test(line)) {
      if (!/;\s*$/.test(line)) skip = 'export';
      continue;
    }
    // The name of a heading for links stands behind it in many ways. It moves behind a mark that no text has.
    const head = /^(\s{0,3}#{1,6}\s.*?)\s*\{\s*(?:#|\/\*\s*)([\w-]+)[^}]*\}\s*#*\s*$/.exec(line);
    if (head) {
      out.push(`${head[1]}${ID}${head[2]}`);
      continue;
    }
    const block = new RegExp(`^\\s*(?::{3,}|/{3,}|!{3}|\\?{3}\\+?)\\s*\\{?(${KINDS})\\b`, 'i').test(line);
    if (block) out.push(OPEN);
    else if (/^\s*(:{3,}|\/{3,})\s*$/.test(line)) out.push(CLOSE);
    else if (/^\s*(:{3,}|\/{3,}\s+\w)/.test(line)) out.push('');
    else {
      out.push(
        line
          .replace(new RegExp(`<(${KINDS})(\\s[^>]*)?>`, 'gi'), (all, name: string) => (/^[A-Z]/.test(name) || /^(note|tip|warning|info|caution|danger|important|hint)$/i.test(name) ? OPEN : all))
          .replace(new RegExp(`</(${KINDS})>`, 'gi'), (all, name: string) => (/^[A-Z]/.test(name) || /^(note|tip|warning|info|caution|danger|important|hint)$/i.test(name) ? CLOSE : all))
          // Any other component: its tags go, what is inside stays.
          .replace(/(`[^`]*`)|<\/?[A-Z][\w.]*(?:\s+[\w:-]+(?:=(?:"[^"]*"|'[^']*'|\{[^}]*\}))?)*\s*\/?>/g, (all, code?: string) => code ?? '\n\n')
          .replace(/(`[^`]*`)|\{\/\*(?!\s*[\w-]+\s*\*\/\}\s*$)[\s\S]*?\*\/\}/g, (all, code?: string) => code ?? ''),
      );
    }
  }
  return { text: out.join('\n').replace(/\{\{[<%][^}]*\}\}/g, ''), ...(title ? { title } : {}) };
}

const entity = (s: string): string => s.replace(/&(amp|lt|gt|quot|nbsp|#39|#x27);/g, (_, e: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ' })[e] ?? "'");
/** The words of a line. Names of code keep their backticks. */
function words(tokens: Token[] | undefined): string {
  return tidy((tokens ?? []).map((t): string => {
    if (t.type === 'codespan') return `\`${entity(t.text as string)}\``;
    if (t.type === 'br') return ' ';
    if (t.type === 'image') return '';
    if (t.type === 'html') return / *<br/i.test(t.raw) ? ' ' : '';
    if ('tokens' in t && t.tokens?.length) return words(t.tokens).replace(/^/, /^\s/.test(t.raw) ? ' ' : '') + (/\s$/.test(t.raw) && t.type === 'text' ? ' ' : '');
    return entity('text' in t ? String(t.text) : t.raw);
  }).join(''));
}
/** The address of a heading, made the way GitHub makes it. */
export const slug = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s+/g, '-');

/** files: code that the text takes from other files, by the name used in the text. gaps gets the ones that are missing. */
export function readMarkdown(source: string, url: string, files = new Map<string, string>(), gaps: string[] = []): Page {
  const { text, title: named } = clean(fill(source, files, gaps));
  const start: Section = { path: [], blocks: [] };
  const out: Section[] = [start];
  const heads: { level: number; text: string }[] = [];
  let now = start;
  let note = 0;
  const add = (b: Block): void => void now.blocks.push(b);
  const say = (s: string, kind: 'text' | 'note' = 'text'): void => {
    if (/[\p{L}\p{N}]/u.test(s)) add({ kind: note ? 'note' : kind, text: s });
  };
  const code = (t: Tokens.Code): void => {
    const [lang = '', ...rest] = (t.lang ?? '').trim().split(/[\s,{]+/);
    const file = /(?:title|file(?:name)?)=["']?([^"'\s]+)/.exec(t.lang ?? '')?.[1] ?? rest.find((w) => /^[\w./-]+\.\w{1,5}$/.test(w));
    // Lines that begin with "# " are hidden in the docs of Rust.
    const body = /^rust/i.test(lang) ? t.text.split('\n').filter((l) => !/^\s*#( |$)/.test(l)).join('\n') : t.text;
    if (body.trim()) add({ kind: 'code', text: body.replace(/[ \t]+$/gm, '').replace(/^\n+|\s+$/g, ''), ...(/^[a-z][\w+#.-]*$/i.test(lang) && !/^(text|plain|plaintext|none)$/i.test(lang) ? { lang: lang.toLowerCase() } : {}), ...(file ? { file } : {}) });
  };
  const list = (l: Tokens.List): void => {
    let items: string[] = [];
    const close = (): void => {
      if (items.length) add({ kind: 'list', items, ...(l.ordered ? { numbered: true } : {}) });
      items = [];
    };
    const point = (item: Tokens.ListItem, deep: number, nr: number): void => {
      const [own, rest]: [string[], Token[]] = [[], []];
      for (const t of item.tokens) (t.type === 'text' || t.type === 'paragraph' ? own.push(words((t as Tokens.Text).tokens ?? [t])) : rest.push(t));
      const line = tidy(own.join(' '));
      if (line) items.push(`${'  '.repeat(deep)}${line}`);
      for (const t of rest) {
        if (t.type === 'list') (t as Tokens.List).items.forEach((x, i) => point(x, deep + 1, i + 1));
        else if (t.type !== 'space') {
          if (l.ordered && !deep && items.length === 1) say(`${nr}. ${items.pop()}`);
          close();
          walk([t]);
        }
      }
    };
    l.items.forEach((item, i) => point(item, 0, (Number(l.start) || 1) + i));
    close();
  };
  function walk(tokens: Token[]): void {
    for (const t of tokens) {
      if (t.type === 'heading') {
        const h = t as Tokens.Heading;
        const [named = '', id] = words(h.tokens).split(ID);
        const line = named.replace(/^\d+(\.\d+)*\.?\s+(?=\p{L})/u, '').replace(/\s*[#*]+$/, '').trim();
        if (!line) continue;
        while (heads.length && heads.at(-1)!.level >= h.depth) heads.pop();
        heads.push({ level: h.depth, text: line });
        now = { path: heads.map((x) => x.text), anchor: id ?? slug(line), blocks: [] };
        out.push(now);
      } else if (t.type === 'paragraph' || t.type === 'text') say(words((t as Tokens.Paragraph).tokens));
      else if (t.type === 'code') code(t as Tokens.Code);
      else if (t.type === 'list') list(t as Tokens.List);
      else if (t.type === 'table') {
        const table = t as Tokens.Table;
        add({ kind: 'table', rows: [table.header, ...table.rows].map((row) => row.map((c) => words(c.tokens))) });
      } else if (t.type === 'blockquote') {
        note++;
        const kids = (t as Tokens.Blockquote).tokens;
        const at = now.blocks.length;
        walk(kids);
        note--;
        // "[!NOTE]" is how GitHub marks a note.
        const first = now.blocks[at];
        if (first && 'text' in first) first.text = first.text.replace(/^\[!\w+\]\s*/, '');
      } else if (t.type === 'html') {
        if (/<!--note-->/.test(t.raw)) note++;
        else if (/<!--\/note-->/.test(t.raw)) note = Math.max(0, note - 1);
        else for (const s of sectionsOf(tree(t.raw.replace(/<!--[\s\S]*?-->/g, ''), true))) s.blocks.forEach(add);
      }
    }
  }
  walk(marked.lexer(text, { gfm: true }));
  const sections = out.map((s) => ({ ...s, blocks: calm(s.blocks) })).filter((s) => s.blocks.length);
  const title = named || out.find((s) => s.path.length)?.path[0] || '';
  const lone = sections[0]?.path.length && out.filter((s) => s.path.length === 1).length === 1 && !named;
  // With a title above the text, the headings of the text stand below it.
  return { url, title, sections: sections.map((s) => ({ ...s, path: !named || lone || s.path[0] === named ? (s.path.length ? s.path : [title]) : [named, ...s.path] })) };
}
