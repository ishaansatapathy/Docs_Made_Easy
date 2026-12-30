// Reads a small invented docs website that runs on this computer: is every piece of it in a lesson, once, and nothing else?
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { open } from './open';

process.env.ENGINE_ALLOW_LOCAL = '1';
const { begin } = await import('../engine/ingest');
const { coverage } = await import('../engine/map');
const { Store } = await import('../engine/store');
const { plain } = await import('../engine/types');

const MENU: [group: string, pages: [path: string, title: string][]][] = [
  ['Getting started', [['install', 'Install Kettle'], ['first-cup', 'The first cup']]],
  ['Guide', [['heating', 'Heating'], ['safety', 'Safety rules']]],
  ['Reference', [['options', 'Options'], ['gone', 'A page that is gone']]],
];
const filler = (mark: string, n = 45): string => `Kettle ${mark} ${Array.from({ length: n }, (_, i) => ['keeps', 'the', 'water', 'moving', 'while', 'a', 'small', 'sensor', 'reads', 'it'][i % 10]).join(' ')}.`;
const CODE = "const kettle = require('kettle');\n\nconst pot = kettle({ target: 96 });\npot.on('ready', () => {\n  pot.pour('cup'); // zqcodea <b>\n});";
const escaped = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const PAGES: Record<string, string> = {
  '': `<h1>Kettle documentation</h1><p>${filler('zqhomea', 120)}</p>`,
  install: `<h1>Install Kettle</h1><p>${filler('zqinsta')}</p><h2 id="npm">With npm</h2><pre><code class="language-bash">npm install kettle zqcodeb</code></pre><p>${filler('zqinstb', 70)}</p>`,
  'first-cup': `<h1>The first cup</h1><p>${filler('zqcupa')}</p><pre><code class="language-js">${escaped(CODE)}</code></pre><ol><li>Fill it zqstepa</li><li>Switch it on zqstepb<ul><li>and wait zqstepc</li></ul></li></ol><p>${filler('zqcupb', 60)}</p>`,
  heating: `<h1>Heating</h1><p>${filler('zqheata', 70)}</p><h2 id="loop">The loop</h2><p>${filler('zqheatb', 80)}</p><h2 id="lid">An open lid</h2><p>If the lid is open, <code>pot.heat()</code> throws a <code>LidError</code> zqheatc.</p><p>${filler('zqheatd', 60)}</p>`,
  safety: `<h1>Safety rules</h1><div class="admonition warning"><p class="admonition-title">Warning</p><p>Never heat an empty kettle zqwarna.</p></div><p>${filler('zqsafea', 110)}</p>`,
  options: `<h1>Options</h1><p>${filler('zqopta')}</p><table><thead><tr><th>Name</th><th>Default</th></tr></thead><tbody><tr><td><code>target</code></td><td>96 zqcella</td></tr><tr><td><code>quiet</code></td><td>false zqcellb</td></tr></tbody></table><p>${filler('zqoptb', 70)}</p>`,
};
const menu = MENU.map(([g, list]) => `<li><span>${g}</span><ul>${list.map(([p, t]) => `<li><a href="/docs/${p}">${t}</a></li>`).join('')}</ul></li>`).join('');
const html = (path: string): string => `<!doctype html><html lang="en"><head><title>${MENU.flatMap((m) => m[1]).find((p) => p[0] === path)?.[1] ?? 'Home'} | Kettle</title></head><body>
<header><a href="/">Kettle</a><a href="/blog">Blog</a></header><nav class="sidebar"><ul><li><a href="/docs/">Kettle documentation</a></li>${menu}</ul></nav>
<main><article>${PAGES[path]}</article></main><footer><p>Was this page helpful? zqfooter</p><p>We use cookies zqcookie</p></footer><script>var zqscript = 1;</script></body></html>`;

const folder = mkdtempSync(join(tmpdir(), 'kettle-'));
const store = await open(join(folder, 'docs.db'));
/** How often a page of the docs was read. */
let asked = 0;
const server = createServer((req, res) => {
  const path = /^\/docs\/([\w-]*)\/?$/.exec(req.url ?? '')?.[1];
  if (path) asked++;
  const known = path !== undefined && path in PAGES;
  res.writeHead(known ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' }).end(known ? html(path) : '<h1>Not found</h1>');
});
let site = '';
before(async () => {
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => {
  server.close();
  store.close();
  rmSync(folder, { recursive: true, force: true });
});

const text = async (id: string): Promise<string> => (await store.sections(id)).flatMap((s) => [...s.blocks.map(plain), ...s.blocks.flatMap((b) => (b.kind === 'code' ? (b.also ?? []).map((a) => a.text) : []))]).join('\n');

test('a docs website is read whole, and every piece is in exactly one lesson', async () => {
  // The link is one from the middle of the docs.
  const { id, go } = await begin(store, { link: `${site}/docs/heating` });
  await go!();
  const [doc, pages, sections, lessons, chapters] = await Promise.all([store.doc(id), store.pages(id), store.sections(id), store.lessons(id), store.chapters(id)]);
  assert.equal(doc!.state, 'ready');
  assert.equal(pages.filter((p) => p.state === 'ready').length, 6);
  assert.deepEqual(pages.filter((p) => p.state === 'failed').map((p) => p.title), ['A page that is gone']);

  const all = await text(id);
  const marks = [...new Set(Object.values(PAGES).join(' ').match(/zq[a-z]+/g)!)];
  assert.equal(marks.length, 20);
  for (const m of marks) assert.equal(all.split(new RegExp(`\\b${m}\\b`)).length - 1, 1, `${m} has to be there once`);
  for (const m of ['zqfooter', 'zqcookie', 'zqscript']) assert.ok(!all.includes(m), `${m} does not belong to the docs`);
  assert.ok(all.includes(CODE), 'code stays exactly as it is');

  const { blocks, held, twice } = coverage(sections, lessons);
  assert.deepEqual([held, twice], [blocks, 0]);
  const names = chapters.map((c) => c.title);
  assert.deepEqual(['Getting started', 'Guide', 'Reference'].filter((g) => !names.includes(g)), []);
  assert.ok(lessons.length >= 5);
});

test('docs that were read today are not read again', async () => {
  const was = asked;
  const { go } = await begin(store, { link: `${site}/docs/` });
  assert.equal(go, undefined);
  assert.equal(asked, was);
});

test('the search finds the place of a question', async () => {
  const id = (await store.docs())[0]!.id;
  const found = await store.search(id, 'What happens when the lid is open?');
  assert.ok(found[0]!.path.includes('An open lid'));
});

test('a Markdown file is read like a page', async () => {
  const md = '# Kettle\n\nIt heats water zqfilea.\n\n## Lid\n\n```js\npot.close()\n```\n\n- one zqfileb\n- two zqfilec\n';
  const { id, go } = await begin(store, { file: { name: 'kettle.md', data: new TextEncoder().encode(md) } });
  await go!();
  const all = await text(id);
  for (const m of ['zqfilea', 'zqfileb', 'zqfilec', 'pot.close()']) assert.equal(all.split(m).length - 1, 1, m);
  const { blocks, held, twice } = coverage(await store.sections(id), await store.lessons(id));
  assert.deepEqual([held, twice], [blocks, 0]);
});
