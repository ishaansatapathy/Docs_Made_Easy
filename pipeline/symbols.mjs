/**
 * Makes the symbols of the board: the real logos as small files, and the line icons as lines that the board can draw.
 *
 *   node pipeline/symbols.mjs                 makes everything again, and gets the sources that are not in art/raw/symbols yet
 *   node pipeline/symbols.mjs sheets [names]  makes pictures of them in art/raw/symbols/sheets, to look at
 *   node pipeline/symbols.mjs choices <names>  shows every drawing there is for some logos, in art/raw/symbols/choices.png
 *
 * public/symbols/<name>.svg  the logos
 * engine/symbols.json        their names, and the line icons
 * Where every symbol comes from and what its owner allows stands in public/symbols/README.md.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import sharp from 'sharp';

const RAW = join('art', 'raw', 'symbols');
const OUT = join('public', 'symbols');
/** The colour of the board, and its white. */
const BOARD = '#141615';
const WHITE = '#f2f0ea';

/* ---------- getting the sources ---------- */
const PACKS = ['logos', 'devicon', 'thesvg-color', 'simple-icons', 'lucide', 'skill-icons'];
const GOOGLE = 'https://services.google.com/fh/files/misc/';
const ZIPS = {
  aws: 'https://d1.awsstatic.com/onedam/marketing-channels/website/public/shared/architecture-icon-release/Icon-package_07312026.5846e92413caa21490223536cc97f1269e44fa92.zip',
  gcp: `${GOOGLE}google-cloud-legacy-icons.zip`, 'gcp-core': `${GOOGLE}core-products-icons.zip`, 'gcp-groups': `${GOOGLE}category-icons.zip`,
  oci: 'https://docs.oracle.com/iaas/Content/Resources/Assets/OCI-Style-Guide-for-Drawio.zip',
  net: 'https://codeload.github.com/ecceman/affinity/zip/refs/heads/master',
};
const K8S = { infrastructure_components: ['unlabeled', 'control-plane etcd node'], control_plane_components: ['labeled', 'api c-c-m c-m k-proxy kubelet sched'], resources: ['unlabeled', 'c-role cm crb crd cronjob deploy ds ep group hpa ing job limits netpol ns pod psp pv pvc quota rb role rs sa sc secret sts svc user vol vpa'] };

async function get(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return Buffer.from(await res.arrayBuffer());
}
async function fetchAll() {
  for (const d of ['packs', 'zips', 'k8s']) mkdirSync(join(RAW, d), { recursive: true });
  for (const p of PACKS) {
    const folder = join(RAW, 'packs', p);
    if (existsSync(join(folder, 'icons.json'))) continue;
    mkdirSync(folder, { recursive: true });
    const { dist } = JSON.parse(await get(`https://registry.npmjs.org/@iconify-json/${p}/latest`));
    writeFileSync(join(folder, 'pack.tgz'), await get(dist.tarball));
    spawnSync('tar', ['-xzf', 'pack.tgz', '--strip-components=1'], { cwd: folder });
  }
  for (const [name, url] of Object.entries(ZIPS)) if (!existsSync(join(RAW, 'zips', `${name}.zip`))) writeFileSync(join(RAW, 'zips', `${name}.zip`), await get(url));
  for (const [group, [form, names]] of Object.entries(K8S)) for (const n of names.split(' ')) {
    const file = join(RAW, 'k8s', `${n}.svg`);
    if (!existsSync(file)) writeFileSync(file, await get(`https://raw.githubusercontent.com/kubernetes/community/main/icons/svg/${group}/${form}/${n}.svg`));
  }
  const more = { 'brands.json': 'https://raw.githubusercontent.com/simple-icons/simple-icons/develop/data/simple-icons.json', 'devicon.json': 'https://raw.githubusercontent.com/devicons/devicon/master/devicon.json' };
  for (const [name, url] of Object.entries(more)) if (!existsSync(join(RAW, name))) writeFileSync(join(RAW, name), await get(url));
  if (!existsSync(join(RAW, 'words.json'))) throw new Error('art/raw/symbols/words.json is missing: a list of ordinary English words in small letters, like the npm package wordlist-english up to size 60.');
}
/** The files of a zip, without a library: name and content. */
function unzip(file, wanted) {
  const b = readFileSync(join(RAW, 'zips', file));
  let at = b.lastIndexOf(Buffer.from('504b0506', 'hex'));
  const count = b.readUInt16LE(at + 10);
  at = b.readUInt32LE(at + 16);
  const out = [];
  for (let i = 0; i < count; i++) {
    const [how, size, nameLong, extra, note, start] = [b.readUInt16LE(at + 10), b.readUInt32LE(at + 20), b.readUInt16LE(at + 28), b.readUInt16LE(at + 30), b.readUInt16LE(at + 32), b.readUInt32LE(at + 42)];
    const name = b.toString('utf8', at + 46, at + 46 + nameLong);
    at += 46 + nameLong + extra + note;
    if (name.includes('__MACOSX') || !wanted.test(name)) continue;
    const from = start + 30 + b.readUInt16LE(start + 26) + b.readUInt16LE(start + 28);
    const data = b.subarray(from, from + size);
    out.push([name, (how ? inflateRawSync(data) : data).toString('utf8')]);
  }
  return out;
}

/* ---------- names ---------- */
const keyOf = (s) => s.toLowerCase().replace(/\+/g, 'p').replace(/#/g, 'sharp').replace(/^\.net/, 'dotnet').replace(/[^\p{L}\p{N}]/gu, '');
/** The same thing under another name, in the sources or in the mouth of a developer. The first is the one we use. */
const SAME = `javascript js ecmascript jscript|typescript ts|nodejs node|react reactjs|vue vuejs|angular angularjs|nextjs next|nuxt nuxtjs|svelte sveltejs|solid solidjs|preact preactjs|express expressjs|nestjs nest|python py python3|java|go golang|rust rustlang|c clang|cpp cplusplus cpp11 cxx|csharp|fsharp|dotnet net dotnetcore netcore|ruby|rubyonrails rails|php|swift|kotlin|dart|r rlang|objectivec|html html5|css css3|sass scss|tailwindcss tailwind|postgresql postgres psql pgsql|mysql|mariadb|mongodb mongo|sqlite sqlite3|sqlserver microsoftsqlserver mssqlserver mssql|redis|cassandra apachecassandra|dynamodb|elasticsearch|elastic|kafka apachekafka|rabbitmq|spark apachespark|airflow apacheairflow|flink apacheflink|hadoop apachehadoop|solr apachesolr|maven apachemaven|jmeter apachejmeter|pulsar apachepulsar|hive apachehive|couchdb apachecouchdb|superset apachesuperset|cordova apachecordova|cloudstack apachecloudstack|groovy apachegroovy|tomcat apachetomcat|druid apachedruid|nifi apachenifi|kylin apachekylin|doris apachedoris|rocketmq apacherocketmq|avro apacheavro|echarts apacheecharts|arrow apachearrow|camel apachecamel|ignite apacheignite|apache apachesoftwarefoundation|docker|kubernetes k8s|k3s|helm|terraform|ansible|nginx|git|github|gitlab|bitbucket|githubactions|githubcopilot copilot|azuredevops|aws amazonwebservices amazonaws|googlecloud gcp googlecloudplatform|azure microsoftazure|digitalocean|vscode visualstudiocode vscodeeditor|visualstudio|intellijidea intellij|materialui mui|nodered|reactquery tanstackquery|reactrouter|threejs|d3 d3js|chartjs|socketio|graphql|apollographql apollo apollostack|jwt jsonwebtokens jsonwebtoken|prisma|sequelize|typeorm|drizzle drizzleorm|webassembly wasm|webgl|webgpu|webrtc|babel babeljs|webpack|rollup rollupjs|vite vitejs|vitest|jest jestjs|mocha mochajs|cypress cypressio|playwright|puppeteer|storybook|eslint|prettier|npm|pnpm|yarn yarnpkg|bun bunjs|deno denojs|django|djangorest djangorestframework|flask|fastapi|spring springframework|springboot|hibernate|laravel|symfony|wordpress|drupal|jquery|bootstrap|redux reduxjs|mobx|zustand|rxjs reactivex|electron electronjs|reactnative|flutter|expo|ionic|android|ios appleios|apple|linux tux linuxtux|ubuntu|debian|centos|fedora|redhat|archlinux|alpinelinux|windows microsoftwindows|bash gnubash|powershell|vim|neovim|emacs gnuemacs|latex|markdown md|json|yaml|xml|toml|svg|chrome googlechrome chromebrowser|firefox mozillafirefox|safari|edge microsoftedge msedge|openai chatgpt|claude claudeai|anthropic|gemini googlegemini|huggingface|langchain|langgraph|llamaindex|ollama|mistral mistralai|pytorch|tensorflow|keras|scikitlearn sklearn|pandas|numpy|jupyter jupyternotebook|opencv|neo4j|pinecone|qdrant|weaviate|milvus|chroma chromadb|supabase|firebase|appwrite|prometheus|grafana|opentelemetry otel|jaeger jaegertracing|datadog|sentry|newrelic|splunk|kibana|logstash|jenkins|circleci circle|travisci travis|argocd argo|vault hashicorpvault|consul|nomad|packer|vagrant|istio|envoy envoyproxy|linkerd|traefik traefikproxy|kong|postman|swagger|openapi openapiinitiative|figma|slack|discord|stripe|paypal|netlify|vercel|heroku|cloudflare|cloudflareworkers|fastly|flyio fly|railway|render|n8n|openid openidconnect oidc|oauth oauth2|letsencrypt|elixir|erlang|haskell|scala|clojure|clojurescript cljs|lua|perl|julia|ocaml|zig ziglang|solidity|ethereum|bitcoin|webcomponents|htmx|astro|remix|gatsby|gulp gulpjs|grunt gruntjs|backbone backbonejs|ember emberjs|alpinejs|lodash|axios|zod|trpc|hono|fastify|koa koajs|hapi hapijs|ajv|mongoose|knex knexjs|pm2|nodemon|modelcontextprotocol mcp|flyway|liquibase|junit junit5|pytest|selenium|gradle|cmake|llvm|gcc gnucompilercollection|raspberrypi|arduino|unity unity3d|unrealengine unreal|godot godotengine|blender|qt|gtk|vuetify vuetifyjs|pinia|vuerouter|quasar quasarframework|scylla scylladb|cockroachdb cockroachlabs cockroach|timescale timescaledb|influxdb influxdata|clickhouse|snowflake|databricks|bigquery googlebigquery|planetscale|tidb|yugabytedb yugabyte|fly|excel microsoftexcel|word microsoftword|powerpoint microsoftpowerpoint|outlook microsoftoutlook|office microsoftoffice|teams microsoftteams|sharepoint microsoftsharepoint|exchange microsoftexchange|onedrive microsoftonedrive|powerbi microsoftpowerbi|access microsoftaccess|sanity sanityio|wsl|zsh ohmyzsh|xcode|androidstudio|eclipse eclipseide|pycharm|webstorm|webkit|v8 v8engine|esbuild|swc swcrs|turborepo turbo|nx nrwl nxdev|lerna|oxc oxcproject|biome biomejs|tauri tauriapps|tanstack|effect effectts|convex convexdev|clerk clerkdev|auth0|okta|keycloak|supertokens|resend|twilio|sendgrid|mailgun|algolia|meilisearch|typesense|contentful|strapi strapiio|payloadcms payload|ghost ghostorg|shopify|woocommerce|magento|squarespace|webflow|wix|notion|airtable|jira|confluence|trello|linear linearapp|asana|zoom zoomus|whatsapp|telegram|messenger facebookmessenger|instagram|facebook|youtube|linkedin|reddit|tiktok|twitch|spotify|netflix|google|googledrive|googlesheets|googledocs|googlecalendar|googlemaps|googleanalytics|googletagmanager|googlepay|googleplay|googlechat|googlemeet|googletranslate|googlecolab colab|googleads|googleforms|googleappsscript|googleearthengine|gmail googlegmail|ibm|ibmcloud|ibmwatson|oracle|sap|salesforce|vmware|cisco|intel|amd|nvidia|arm|dell|hp|huawei|cpanel cpanelwhm|ftp|ssh|bluetooth|wifi|nfc|rss|zapier|make makecom|ifttt|hashicorp|databento|websocket ws|grpc|protobuf protocolbuffers|msgpack messagepack|gopher gophergo|gnu|commonlisp lisp|scheme|prolog|fortran|cobol|matlab|octave|wolfram wolframlanguage wolframmathematica|vlang|nim nimlang|crystal crystallang|elm elmlang|purescript|reasonml reason|rescript|coffeescript|assembly assemblylanguage|assemblyscript|hacklang|racket|raku|visualbasic|delphi|pascal|abap|apex|cuda|opencl|opengl|vulkan|metal|directx`.split('|').map((x) => x.split(' '));
const first = new Map(SAME.flatMap(([name, ...also]) => [name, ...also].map((a) => [a, name])));
/** Two things have the same short name in the sources. */
for (const k of ['clang', 'fly', 'net', 'next', 'node', 'nest', 'circle', 'make', 'ws', 'metal', 'word', 'office', 'access', 'exchange', 'argo', 'reason']) first.delete(k);
const nameOf = (key) => first.get(key) ?? key;

/* ---------- cleaning ---------- */
/** Two decimals are enough for a drawing that is 100 or more wide, three for a small one. */
const round = (svg) => {
  const wide = Number(/viewBox="[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)/.exec(svg)?.[1] ?? 0);
  if (wide < 12) return svg;
  const n = wide >= 100 ? 2 : 3;
  return svg.replace(/\s(d|points|x|y|cx|cy|r|rx|ry|width|height|x1|x2|y1|y2)="([^"]*)"/g, (_, k, v) => ` ${k}="${v.replace(/-?\d*\.\d+/g, (m) => {
    if (m.length - m.indexOf('.') - 1 <= n) return m;
    const short = String(+Number(m).toFixed(n)).replace(/^(-?)0\./, '$1.');
    // ".51.52" are two numbers: without its point the first one would run into the second.
    return short.includes('.') || k !== 'd' ? short : `${short}.0`;
  })}"`);
};
const unref = (svg) => {
  const used = new Set([...svg.matchAll(/(?:url\(#|href="#)([^)"]+)/g)].map((m) => m[1]));
  return svg.replace(/\sid="([^"]*)"/g, (all, id) => (used.has(id) ? all : ''));
};
/** Some files keep their colours in a style sheet. They move to the shapes, so that nothing gets lost. */
function dressed(svg) {
  const rules = new Map();
  for (const [, css] of svg.matchAll(/<style[^>]*>([^]*?)<\/style>/g)) for (const [, who, what] of css.replace(/<!\[CDATA\[|\]\]>|\/\*[^]*?\*\//g, '').matchAll(/([^{}]+)\{([^}]*)\}/g)) for (const w of who.split(',')) {
    const name = /^\s*(?:\w+)?\.([\w-]+)\s*$/.exec(w)?.[1];
    if (name) rules.set(name, `${rules.get(name) ?? ''}${what.trim().replace(/;?$/, ';')}`);
  }
  if (!rules.size) return svg;
  return svg.replace(/<style[^>]*>[^]*?<\/style>/g, '').replace(/<(\w+)\b([^>]*?)\sclass="([^"]*)"([^>]*?)(\/?)>/g, (_, tag, a, names, b, end) => {
    const own = /\sstyle="([^"]*)"/.exec(a + b)?.[1] ?? '';
    const css = names.split(/\s+/).map((n) => rules.get(n) ?? '').join('') + own;
    return `<${tag}${(a + b).replace(/\sstyle="[^"]*"/, '')}${css ? ` style="${css.replace(/"/g, "'")}"` : ''}${end}>`;
  });
}
/** Only the drawing: no comments, no notes of drawing programs, nothing that could load or run something. */
function clean(svg) {
  const s = dressed(svg).replace(/<\?xml[^>]*\?>|<!DOCTYPE[^>]*>|<!--[^]*?-->/g, '')
    .replace(/<(metadata|title|desc|script|foreignObject|sodipodi:namedview)\b[^>]*?(\/>|>[^]*?<\/\1>)/gi, '')
    .replace(/<(\/?)svg:/g, '<$1')
    .replace(/\s(?:on\w+|data-[\w-]+|xml:space|xmlns:(?!xlink)[\w-]+|(?:sodipodi|inkscape|serif|sketch|rdf|dc|cc):[\w-]+|class)="[^"]*"/gi, '')
    .replace(/\s(?:xlink:)?href="(?!#|data:image)[^"]*"/gi, '')
    .replace(/>\s+</g, '><').replace(/\s*\n\s*/g, ' ').trim();
  const [, head = '', body = ''] = /<svg\b([^>]*)>([^]*)<\/svg>/.exec(s) ?? [];
  const box = /viewBox="([^"]+)"/.exec(head)?.[1] ?? `0 0 ${parseFloat(/\bwidth="([^"]+)"/.exec(head)?.[1] ?? '64')} ${parseFloat(/\bheight="([^"]+)"/.exec(head)?.[1] ?? '64')}`;
  // What the root says about colours and lines still counts.
  const keep = [...head.matchAll(/\s(fill|stroke|stroke-width|stroke-linecap|stroke-linejoin|fill-rule|clip-rule|style)="([^"]*)"/g)].map((m) => m[0]).join('');
  const link = /xlink:/.test(body) ? ' xmlns:xlink="http://www.w3.org/1999/xlink"' : '';
  return round(unref(`<svg xmlns="http://www.w3.org/2000/svg"${link} viewBox="${box}"${keep}>${body.replace(/<defs\s*\/>|<g\s*\/>|<g\s*><\/g>/g, '')}</svg>`));
}
/** A pack of Iconify: every icon as a file of its own. */
function pack(name) {
  const d = JSON.parse(readFileSync(join(RAW, 'packs', name, 'icons.json'), 'utf8'));
  const [w, h] = [d.width ?? 16, d.height ?? 16];
  return new Map(Object.entries(d.icons).map(([k, i]) => [k, { w: i.width ?? w, h: i.height ?? h, svg: `<svg xmlns="http://www.w3.org/2000/svg"${/xlink:/.test(i.body) ? ' xmlns:xlink="http://www.w3.org/1999/xlink"' : ''} viewBox="${i.left ?? 0} ${i.top ?? 0} ${i.width ?? w} ${i.height ?? h}">${i.body}</svg>` }]));
}

/* ---------- colours on the dark board ---------- */
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const light = ([r, g, b]) => [r, g, b].map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)).reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
const ground = light(rgb(BOARD));
/** Hard to see on the board. */
const dim = (c) => (light(c) + 0.05) / (ground + 0.05) < 1.9;
const SIZE = 72;
/** Looks at a symbol as it will be seen. lost: which part of it nobody sees, because it is dark and nothing bright lies behind it. fill: how much of the field it covers. */
async function look(svg) {
  const { data } = await sharp(Buffer.from(svg), { density: 200, limitInputPixels: false }).resize(SIZE, SIZE, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const at = (x, y) => (y * SIZE + x) * 4;
  const solid = (i) => data[i + 3] > 110;
  const dark = (i) => dim([data[i], data[i + 1], data[i + 2]]);
  const seen = new Uint8Array(SIZE * SIZE);
  const wait = [];
  for (let k = 0; k < SIZE; k++) wait.push([k, 0], [k, SIZE - 1], [0, k], [SIZE - 1, k]);
  let [all, lost, bright] = [0, 0, 0];
  for (let i = 0; i < data.length; i += 4) if (solid(i)) {
    all++;
    if (!dark(i)) bright++;
  }
  // From the edge inwards, through everything that is empty or dark.
  while (wait.length) {
    const [x, y] = wait.pop();
    if (x < 0 || y < 0 || x >= SIZE || y >= SIZE || seen[y * SIZE + x]) continue;
    const i = at(x, y);
    if (solid(i) && !dark(i)) continue;
    seen[y * SIZE + x] = 1;
    if (solid(i)) lost++;
    wait.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  return { lost: all ? lost / all : 1, bright: all ? bright / all : 0, fill: all / (SIZE * SIZE) };
}
const NAMED = { black: '#000000', white: '#ffffff', currentcolor: '#000000' };
const hexOf = (c) => {
  const s = c.trim().toLowerCase();
  if (NAMED[s]) return NAMED[s];
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (/^#[0-9a-f]{3}$/.test(s)) return `#${[...s.slice(1)].map((x) => x + x).join('')}`;
  const m = /^rgb\((\d+)[, ]+(\d+)[, ]+(\d+)\)$/.exec(s);
  return m ? `#${m.slice(1).map((v) => Number(v).toString(16).padStart(2, '0')).join('')}` : undefined;
};
const recolour = (svg, turn) => svg.replace(/((?:fill|stroke|stop-color)(?:="|:\s*))([^";)]+(?:\([^)]*\))?)/g, (all, a, c) => {
  const hex = hexOf(c);
  return hex ? `${a}${turn(hex)}` : all;
});
/** Dark becomes light and light becomes dark, as the owners do it themselves for a dark page. Colours stay. */
const flip = (svg) => recolour(svg.replace(/<svg /, /<svg [^>]*\sfill=/.test(svg) ? '<svg ' : '<svg fill="#000000" '), (hex) => {
  const c = rgb(hex);
  const [hi, lo] = [Math.max(...c), Math.min(...c)];
  if (dim(c)) return WHITE;
  return hi - lo < 26 && lo > 200 ? BOARD : hex;
});
/** The untouched original on a light tile. */
const tile = (svg) => {
  const [x, y, w, h] = /viewBox="([^"]+)"/.exec(svg)[1].split(/[\s,]+/).map(Number);
  const side = Math.max(w, h) * 1.36;
  const [tx, ty] = [x - (side - w) / 2, y - (side - h) / 2];
  const n = (v) => +v.toFixed(2);
  return svg.replace(/viewBox="[^"]+"/, `viewBox="${n(tx)} ${n(ty)} ${n(side)} ${n(side)}"`).replace(/^(<svg [^>]*>)([^]*)<\/svg>$/, (_, head, body) => `<svg xmlns="http://www.w3.org/2000/svg"${/xlink:/.test(body) ? ' xmlns:xlink="http://www.w3.org/1999/xlink"' : ''} viewBox="${n(tx)} ${n(ty)} ${n(side)} ${n(side)}"><rect x="${n(tx)}" y="${n(ty)}" width="${n(side)}" height="${n(side)}" rx="${n(side * 0.2)}" fill="${WHITE}"/><g${[...head.matchAll(/\s(?:fill|stroke|style|fill-rule|clip-rule|stroke-[a-z]+)="[^"]*"/g)].map((m) => m[0]).join('')}>${body}</g></svg>`);
};
/** What is to be done so that everybody sees it on the dark board. */
async function visible(svg) {
  const now = await look(svg);
  if (now.fill < 0.004) return undefined;
  if (now.lost < 0.3) return { svg, how: '' };
  const other = flip(svg);
  const then = await look(other);
  if (then.lost < 0.12 && Math.abs(then.fill - now.fill) < 0.04 && (now.bright < 0.06 || then.bright > 0.9)) return { svg: other, how: 'flip' };
  return { svg: tile(svg), how: 'tile' };
}

/* ---------- the logos of technologies ---------- */
/**
 * What was decided by hand. pick: this drawing and no other. none: leave the logo out.
 * sure, proof, own: how much a name says that is also an ordinary word, see engine/symbols.ts. say: more names.
 */
const CHOICE = existsSync(join('pipeline', 'symbols.pick.json')) ? JSON.parse(readFileSync(join('pipeline', 'symbols.pick.json'), 'utf8')) : { pick: {}, one: [], none: [], sure: [], proof: [], own: [], say: {} };
const one = new Set(CHOICE.one.map(nameOf));
function techs() {
  const packs = Object.fromEntries(PACKS.filter((p) => p !== 'lucide').map((p) => [p, pack(p)]));
  const brands = JSON.parse(readFileSync(join(RAW, 'brands.json'), 'utf8'));
  const colour = new Map();
  const say = new Map();
  /** Names that people write as several words, like "GitHub Actions". */
  const apart = new Set();
  const also = (name, text) => {
    if (/\w[\s_-]\w/.test(text)) apart.add(keyOf(text));
    (say.get(name) ?? say.set(name, new Set()).get(name)).add(keyOf(text));
  };
  for (const b of brands) {
    const slug = b.slug ?? b.title.toLowerCase().replaceAll('+', 'plus').replaceAll('.', 'dot').replaceAll('&', 'and').normalize('NFD').replace(/[^a-z\d]/g, '');
    colour.set(slug, `#${b.hex}`);
    if (/\w[\s-]\w/.test(b.title)) apart.add(keyOf(b.title));
    const key = nameOf(keyOf(b.title));
    if (one.has(key) || packs.devicon.has(slug)) for (const t of [b.title, ...(b.aliases?.aka ?? [])]) also(key, t);
  }
  const all = new Map();
  const add = (raw, from) => {
    const name = nameOf(keyOf(raw));
    if (CHOICE.none.includes(name)) return;
    if (!all.has(name)) all.set(name, []);
    all.get(name).push(from);
  };
  for (const [k, i] of packs.logos) {
    if (/^aws-/.test(k) || /-(old|classic|mono|monochrome|monochromatic|alt|clean|round|color|\d{4}|boilerplate|legacy|deprecated|official|monochrome-icon)$/.test(k)) continue;
    const plain = k.replace(/-(dark|light)$/, '');
    if (/\w-\w/.test(plain.replace(/-icon$/, ''))) apart.add(keyOf(plain.replace(/-icon$/, '')));
    add(plain.replace(/-icon$/, ''), { from: `logos:${k}`, icon: /-icon$/.test(plain), ...i });
  }
  for (const [k, i] of packs.devicon) if (!/-wordmark$/.test(k)) add(k, { from: `devicon:${k}`, icon: true, ...i });
  // This pack knows thousands of brands. Only those come in that are asked for, or that the others have too.
  for (const [k, i] of packs['thesvg-color']) {
    const key = nameOf(keyOf(k.replace(/-(dark|light)$/, '').replace(/dot(?=js$|io$|ai$|com$|org$|dev$)/, '')));
    if (one.has(key) || all.has(key)) add(key, { from: `thesvg-color:${k}`, icon: true, ...i });
  }
  for (const [k, i] of packs['skill-icons']) if (!/-light$/.test(k)) {
    const key = nameOf(keyOf(k.replace(/-dark$/, '')));
    if (all.has(key) || CHOICE.pick[key]?.startsWith('skill-icons')) add(k.replace(/-dark$/, ''), { from: `skill-icons:${k}`, icon: true, ...i });
  }
  for (const [k, i] of packs['simple-icons']) {
    const key = nameOf(keyOf(k.replace(/(?<=\w)dot(?=js$|io$|ai$|com$|org$|dev$)/, '')));
    const wanted = one.has(key) || CHOICE.pick[key]?.startsWith(`simple-icons:${k}`);
    if (!wanted && !all.has(key)) continue;
    const paint = colour.get(k) ?? WHITE;
    add(key, { from: `simple-icons:${k}`, icon: true, one: true, ...i, svg: i.svg.replaceAll('currentColor', dim(rgb(paint)) ? WHITE : paint) });
  }
  for (const d of JSON.parse(readFileSync(join(RAW, 'devicon.json'), 'utf8'))) for (const t of [d.name, ...d.altnames]) also(nameOf(keyOf(d.name)), t);
  for (const [name, ...rest] of SAME) for (const t of rest) also(name, t);
  for (const [name, list] of Object.entries(CHOICE.say)) for (const t of list) also(name, t);
  return { all, say, apart };
}
/** The best of several drawings of the same logo: square, in its colours, and not too heavy. */
const worth = (c) => {
  const ratio = Math.max(c.w / c.h, c.h / c.w);
  return (ratio > 2.2 ? 60 : ratio > 1.7 ? 24 : ratio > 1.4 ? 8 : 0) + (c.svg.length > 40000 ? 200 : c.svg.length > 16000 ? 14 : c.svg.length > 9000 ? 4 : 0) + (c.one ? 20 : 0) + (c.from.startsWith('logos') ? (c.icon ? 0 : 2) : c.from.startsWith('devicon') ? 3 : c.from.startsWith('thesvg') ? 5 : c.from.startsWith('skill') ? 12 : 0);
};

/* ---------- the clouds ---------- */
const tidy = (s) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
/** Short names that everybody uses. sure: said like this, it can only be the one from AWS. */
const AWS = {
  'simple-storage-service': 's3 amazons3 s3bucket', lambda: 'lambdafunction', dynamodb: 'dynamo', ec2: 'ec2instance', 'elastic-container-service': 'ecs', 'elastic-container-registry': 'ecr', 'elastic-kubernetes-service': 'eks', 'elastic-block-store': 'ebs', efs: 'elasticfilesystem',
  'simple-queue-service': 'sqs', 'simple-notification-service': 'sns', 'simple-email-service': 'ses', 'identity-and-access-management': 'iam', 'key-management-service': 'kms', 'virtual-private-cloud': 'vpc', 'command-line-interface': 'cli awscli',
  'cloud-development-kit': 'cdk awscdk', 'certificate-manager': 'acm', 'managed-streaming-for-apache-kafka': 'msk', 'managed-workflows-for-apache-airflow': 'mwaa', 'elastic-load-balancing': 'elb loadbalancer', 'database-migration-service': 'dms',
  'simple-storage-service-glacier': 'glacier s3glacier', 'opensearch-service': 'opensearch', 'tools-and-sdks': 'sdk awssdk', quick: 'quicksight', 'data-firehose': 'firehose kinesisfirehose', dcv: 'nicedcv', 'fault-injection-service': 'faultinjectionsimulator fis',
  'sagemaker-ai': 'sagemakerai', 'elastic-beanstalk': 'beanstalk', 'iam-identity-center': 'sso awssso', 'step-functions': 'stepfunction', 'gamelift-servers': 'gamelift', 'managed-grafana': '', 'transit-gateway': 'tgw', 'x-ray': 'xray', 'parallel-cluster': 'parallelcluster',
};
/** Services with a name that is an ordinary word: only "AWS Config" is one, "config" is not. */
const VAGUE = new Set('account activate artifact backup batch budgets chatbot cloud config connect detective forecast inspector interconnect iq neuron nova panorama personalize proton q quick repost satellite servercontents shield signer stack support template transform translate analytics storage compute security games containers'.split(' '));
const AWS_SURE = 's3 amazons3 ec2 ec2instance sqs dynamodb cloudfront cloudwatch cloudformation cloudtrail eventbridge route53 elasticache redshift fargate sagemaker awscli awscdk awssdk eks ecr codepipeline codebuild codedeploy codecommit codeartifact guardduty kinesis'.split(' ');
/** Parts of a service with a symbol of their own that people really name. */
const AWS_PART = {
  'internet-gateway': 'igw', 'nat-gateway': '', 'route-table': '', 'elastic-network-interface': 'eni', endpoints: 'vpcendpoint', 'network-access-control-list': 'nacl', 'peering-connection': 'vpcpeering', 'flow-logs': 'vpcflowlogs', 'application-load-balancer': 'alb', 'network-load-balancer': 'nlb', 'classic-load-balancer': '', 'gateway-load-balancer': '',
  'hosted-zone': '', role: 'iamrole', 'elastic-ip-address': 'elasticip', ami: 'amazonmachineimage', 'edge-location': '', 'download-distribution': '', 'bucket-with-objects': '', bucket: '', topic: 'snstopic', queue: 'sqsqueue', template: 'cloudformationtemplate', stack: '', 'vpn-connection': '', 'vpn-gateway': '', 'customer-gateway': '', router: 'vpcrouter', 'dead-letter-queue': '',
};
const K8S_SAY = {
  api: 'apiserver kubeapiserver', 'c-c-m': 'cloudcontrollermanager', 'c-m': 'controllermanager kubecontrollermanager', 'c-role': 'clusterrole', cm: 'configmap', 'control-plane': 'controlplane masternode', crb: 'clusterrolebinding', crd: 'customresourcedefinition customresource', cronjob: 'cronjob', deploy: 'deployment', ds: 'daemonset', ep: 'endpoint endpoints', etcd: 'etcd', group: '', hpa: 'horizontalpodautoscaler', ing: 'ingress', job: 'job', 'k-proxy': 'kubeproxy', kubelet: 'kubelet', limits: 'limitrange', netpol: 'networkpolicy', node: 'node workernode', ns: 'namespace', pod: 'pod', psp: 'podsecuritypolicy', pv: 'persistentvolume', pvc: 'persistentvolumeclaim', quota: 'resourcequota', rb: 'rolebinding', role: 'role', rs: 'replicaset', sa: 'serviceaccount', sc: 'storageclass', sched: 'scheduler kubescheduler', secret: 'secret', sts: 'statefulset', svc: 'service', user: '', vol: 'volume', vpa: 'verticalpodautoscaler',
};
const GCP_SAY = { 'google-kubernetes-engine': 'gke', 'compute-engine': 'gce', pubsub: 'cloudpubsub', 'identity-and-access-management': 'iam cloudiam', 'virtual-private-cloud': 'vpc', 'key-management-service': 'kms cloudkms', 'cloud-storage': 'gcs', 'cloud-load-balancing': 'cloudloadbalancer', bigtable: 'cloudbigtable', memorystore: '', 'cloud-spanner': 'spanner' };
const GCP_SURE = 'bigquery bigtable gke pubsub cloudpubsub firestore dataproc dialogflow'.split(' ');
const NET_SAY = { router: '', switch: 'networkswitch', 'switch-multilayer': 'layer3switch multilayerswitch', firewall: '', loadbalancer: '', server: '', servercluster: '', nas: '', vrf: '', wlc: 'wirelesscontroller', wifi: 'accesspoint wirelessaccesspoint', ldap: '', vm: 'virtualmachine', client: '', laptop: '', printer: '', 'ip-phone': 'ipphone', rj45: 'ethernet ethernetport', hub: '', cloud: 'internet' };
/** These files draw every curve with hundreds of short lines. Points that change nothing go out. */
function fewer(svg, far = 0.25) {
  return svg.replace(/\sd="([^"]+)"/g, (all, d) => {
    if (/[a-km-yhvqst]/.test(d) || /[HVQSTA]/.test(d)) return all;
    const out = [];
    let run = [];
    const gap = ([x, y], [ax, ay], [bx, by]) => {
      const [dx, dy] = [bx - ax, by - ay];
      const long = Math.hypot(dx, dy);
      return long ? Math.abs(dy * (x - ax) - dx * (y - ay)) / long : Math.hypot(x - ax, y - ay);
    };
    const thin = (p) => {
      if (p.length < 3) return p;
      const [most, i] = p.slice(1, -1).reduce(([m, at], q, k) => (gap(q, p[0], p.at(-1)) > m ? [gap(q, p[0], p.at(-1)), k + 1] : [m, at]), [0, 0]);
      return most > far ? [...thin(p.slice(0, i + 1)).slice(0, -1), ...thin(p.slice(i))] : [p[0], p.at(-1)];
    };
    const short = (n) => +n.toFixed(1);
    const flush = () => {
      if (run.length > 1) out.push(`L${thin(run).slice(1).map((q) => q.map(short).join(' ')).join(' ')}`);
      run = run.slice(-1);
    };
    for (const [, c, rest] of d.matchAll(/([MLCZ])([^MLCZ]*)/g)) {
      const n = (rest.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number);
      if (c === 'L') for (let i = 0; i + 1 < n.length; i += 2) run.push([n[i], n[i + 1]]);
      else {
        flush();
        if (c === 'Z') out.push('Z');
        else out.push(c + n.map(short).join(' '));
        if (n.length) run = [n.slice(-2)];
      }
    }
    flush();
    return ` d="${out.join('')}"`;
  });
}
/** Every logo of a cloud: its name, its file, and what people call it. group: these names only count in docs about this cloud. */
function clouds() {
  const out = new Map();
  const put = (group, name, svg, sure = [], here = []) => out.set(`${group}-${name}`, { group, svg: clean(svg), sure: [...new Set(sure.map(keyOf))].filter(Boolean), here: [...new Set(here.map(keyOf))].filter((k) => k && !(group === 'aws' && VAGUE.has(k))) });
  const aws = unzip('aws.zip', /\.svg$/);
  const words = (s) => s.split(' ').filter(Boolean);
  for (const [f, svg] of aws) {
    const file = f.split('/').at(-1);
    const service = /^Arch_(.+?)_64(?:_(Dark|Light))?\.svg$/.exec(file);
    if (service) {
      if (service[2] === 'Light') continue;
      const full = service[1];
      const name = tidy(full.replace(/^(Amazon|AWS)-/, ''));
      const short = words(AWS[name] ?? '');
      const sure = [/^(Amazon|AWS)-/.test(full) ? full : '', ...short.filter((s) => AWS_SURE.includes(s)), ...(AWS_SURE.includes(keyOf(name)) ? [name] : []), ...(/^(Amazon|AWS)-/.test(full) ? [`aws ${name}`, `amazon ${name}`] : [])];
      put('aws', name, svg, sure, [name, ...short]);
      continue;
    }
    const kind = /^Arch-Category_(.+?)_64\.svg$/.exec(file);
    if (kind) put('aws', tidy(kind[1]), svg);
    const area = /^(.+?)_32\.svg$/.exec(file);
    if (area && f.includes('Group')) put('aws', tidy(area[1].replace(/^AWS-/, '').replace(/-VPC$/, '')) + (/^Virtual/.test(area[1]) ? '-group' : ''), svg, [], [area[1].replace(/^AWS-/, '')]);
  }
  for (const [f, svg] of aws) {
    const part = /^Res_(?:Amazon|AWS|Elastic)-(.+?)_(.+?)_48\.svg$/.exec(f.split('/').at(-1));
    if (!part) continue;
    const [service, piece] = [tidy(part[1]), tidy(part[2])];
    // IoT and the firewall have parts with the same names, but nobody means those.
    const said = /^(iot|network-firewall)$/.test(service) ? undefined : AWS_PART[piece];
    if (!out.has(`aws-${piece}`) && said !== undefined) put('aws', piece, svg, [], [piece, ...words(said)]);
    else if (!out.has(`aws-${service}-${piece}`)) put('aws', `${service}-${piece}`, svg);
  }
  const google = (file, name) => unzip(file, /\.svg$/).forEach(([f, svg]) => {
    const n = tidy(name(f));
    const short = words(GCP_SAY[n] ?? '');
    put('gcp', n, svg, [`google ${n}`, `gcp ${n}`, ...[n, ...short].filter((s) => GCP_SURE.includes(keyOf(s)))], [n, ...short, n.replace(/^cloud-/, '')].filter((s) => /-|^(bigquery|firestore|dataflow|dataproc|looker|anthos|apigee|spanner|pubsub|memorystore|filestore|dialogflow|eventarc|workflows|gke|gce|gcs|iam|vpc|kms)$/.test(s) || words(GCP_SAY[n] ?? '').includes(s)));
  });
  google('gcp-groups.zip', (f) => f.split('/')[1].replace(' _ ', ' '));
  google('gcp.zip', (f) => f.split('/').at(-1).slice(0, -4));
  google('gcp-core.zip', (f) => ({ GKE: 'google-kubernetes-engine', 'Vertex AI': 'vertexai', Apigee: 'apigee-api-platform' })[f.split('/')[1]] ?? f.split('/')[1]);
  for (const f of readdirSync(join(RAW, 'k8s'))) {
    const n = f.slice(0, -4);
    if (K8S_SAY[n] !== undefined) put('k8s', n, readFileSync(join(RAW, 'k8s', f), 'utf8'), [], [...words(K8S_SAY[n]), ...(n.length > 1 && !['user', 'group'].includes(n) ? [n] : [])]);
  }
  for (const [f, svg] of unzip('net.zip', /svg\/square\/blue\/(?!.*template).*\.svg$/)) {
    const n = tidy(f.split('/').at(-1).replace(/^sq_|_blue|\.svg$/g, ''));
    put('net', n, fewer(clean(svg)), [], NET_SAY[n] === undefined ? [] : [n, ...words(NET_SAY[n])]);
  }
  for (const [title, svg] of oracle()) put('oci', tidy(title), svg, [`oci ${title}`, `oracle ${title}`], [title]);
  return out;
}
/** Oracle has its symbols in a file for the drawing program draw.io, as shapes made of points. */
function oracle() {
  const [[, text]] = unzip('oci.zip', /OCI Library\.xml$/);
  const open = (s) => decodeURIComponent(inflateRawSync(Buffer.from(s, 'base64')).toString('utf8'));
  const out = [];
  for (const i of JSON.parse(/<mxlibrary>([^]*)<\/mxlibrary>/.exec(text)[1])) {
    const title = (i.title ?? '').replace(/&(?:amp;)?nbsp;/g, ' ').split(' - ').slice(1).join(' ').replace(/ (VM|VCN|CPE|DRG|ADW|ATP|IAM Identity and Access Management)$/, (_, s) => (s.startsWith('IAM') ? ' IAM' : ''));
    if (!title || /^(Logical|Physical)/.test(i.title) || out.some(([t]) => t === title)) continue;
    const places = new Map([['1', [0, 0]]]);
    let body = '';
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [, id, style, parent, geo] of open(i.xml).matchAll(/<mxCell id="(\d+)"[^>]*?style="([^"]*)"[^>]*?parent="(\d+)"[^>]*><mxGeometry ([^>]*?)\/?>/g)) {
      const n = (k) => Number(new RegExp(`\\b${k}="([-\\d.]+)"`).exec(geo)?.[1] ?? 0);
      const [px, py] = places.get(parent) ?? [0, 0];
      const [x, y, w, h] = [px + n('x'), py + n('y'), n('width'), n('height')];
      places.set(id, [x, y]);
      const [shape, fill] = [/shape=stencil\(([^)]+)\)/.exec(style)?.[1], /fillColor=(#[0-9A-Fa-f]{6})/.exec(style)?.[1]];
      if (!shape || !fill) continue;
      const s = open(shape);
      const [sw, sh] = [Number(/<shape[^>]*\bw="([\d.]+)"/.exec(s)?.[1] ?? 100), Number(/<shape[^>]*\bh="([\d.]+)"/.exec(s)?.[1] ?? 100)];
      const v = (t, k, end) => (Number(new RegExp(`\\b${k}="([-\\d.]+)"`).exec(t)[1]) * (end ? h / sh : w / sw) + (end ? y : x)).toFixed(2);
      const d = [...s.matchAll(/<(move|line|curve|quad|close)\b([^>]*)>/g)].map(([, what, t]) => (what === 'close' ? 'Z' : what === 'curve' ? `C${[1, 2, 3].map((k) => `${v(t, `x${k}`)} ${v(t, `y${k}`, true)}`).join(' ')}` : what === 'quad' ? `Q${[1, 2].map((k) => `${v(t, `x${k}`)} ${v(t, `y${k}`, true)}`).join(' ')}` : `${what === 'move' ? 'M' : 'L'}${v(t, 'x')} ${v(t, 'y', true)}`)).join('');
      [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x + w), Math.max(y1, y + h)];
      body += `<path d="${d}" fill="${fill}" fill-rule="evenodd"/>`;
    }
    if (body) out.push([title, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${[x0, y0, x1 - x0, y1 - y0].map((n) => +n.toFixed(2)).join(' ')}">${body}</svg>`]);
  }
  return out;
}

/* ---------- line icons ---------- */
const num = (t, k, or = 0) => Number(new RegExp(`\\s${k}="([-\\d.]+)"`).exec(t)?.[1] ?? or);
const r2 = (v) => +v.toFixed(3);
/** Every shape as a line that the board can draw. */
function lines(svg) {
  return [...svg.matchAll(/<(path|circle|ellipse|rect|line|polyline|polygon)\b([^>]*)>/g)].flatMap(([, kind, t]) => {
    if (kind === 'path') return /\sd="([^"]+)"/.exec(t)[1].split(/(?<=[^mM\s,])\s*(?=M)/).filter(Boolean);
    if (kind === 'line') return [`M${num(t, 'x1')} ${num(t, 'y1')}L${num(t, 'x2')} ${num(t, 'y2')}`];
    if (kind === 'polyline' || kind === 'polygon') return [`M${/points="([^"]+)"/.exec(t)[1].trim()}${kind === 'polygon' ? 'z' : ''}`];
    if (kind === 'rect') {
      const [x, y, w, h] = ['x', 'y', 'width', 'height'].map((k) => num(t, k));
      const r = Math.min(num(t, 'rx', num(t, 'ry')), w / 2, h / 2);
      return [r ? `M${r2(x + r)} ${y}h${r2(w - 2 * r)}a${r} ${r} 0 0 1 ${r} ${r}v${r2(h - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${r}h${r2(2 * r - w)}a${r} ${r} 0 0 1 ${-r} ${-r}v${r2(2 * r - h)}a${r} ${r} 0 0 1 ${r} ${-r}z` : `M${x} ${y}h${w}v${h}h${-w}z`];
    }
    const [cx, cy, rx, ry] = [num(t, 'cx'), num(t, 'cy'), num(t, 'rx', num(t, 'r')), num(t, 'ry', num(t, 'r'))];
    return [`M${r2(cx - rx)} ${cy}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0`];
  });
}
/** Names that Eraser and others use for a line icon that has another name here. */
const LINE_SAY = 'airplane plane|arrow-undo undo-2|arrow-with-dot arrow-up-from-dot|ball volleyball|chair armchair|chart chart-column|chef chef-hat|data-lake waves|dice dices|door door-closed|female venus|male mars|fire flame|flask flask-conical|fridge refrigerator|function square-function|goggles glasses|graduate graduation-cap|lumberyard axe|parking circle-parking|paw paw-print|plugs plug-zap|pound pound-sterling|robot bot|rupee indian-rupee|sort arrow-up-down|square-root radical|tool wrench|tools wrench|tower tower-control|tree tree-deciduous|user-edit user-pen|vr rectangle-goggles|wheelchair accessibility|wifi-router router|yen japanese-yen|zero circle|email mail|message message-square|cart shopping-cart|card credit-card|money banknote|warning triangle-alert|alert triangle-alert|error circle-x|success circle-check|check circle-check|question circle-help|help circle-help|web globe|internet globe|world globe|computer monitor|screen monitor|pc monitor|memory memory-stick|ram memory-stick|disk hard-drive|storage hard-drive|cpu cpu|network network|api webhook|form clipboard-list|table table|graph chart-line|stats chart-column|cache zap|fast zap|lightning zap|speed gauge|time clock|calendar calendar|test flask-conical|build hammer|deploy rocket|launch rocket|security shield|settings settings|config settings|log scroll-text|logs scroll-text|script scroll-text|event calendar|notification bell|teacher presentation|student graduation-cap|people users|team users|group users|person user-round|developer user-round-cog|office building-2|company building-2|shop store|location map-pin|address map-pin|photo image|picture image|music music|sound volume-2|voice mic|loop repeat|cycle repeat|refresh refresh-cw|delete trash-2|trash trash-2|edit pencil|write pencil|code code|merge git-merge|branch git-branch|commit git-commit-horizontal|recipe chef-hat|kitchen cooking-pot|food utensils|plate utensils|train train-front|bus bus|road route|path route|library library|page file-text|file file|files files|json braces|variable variable|string quote|number hash|list list|array brackets|object box|class box|container container|image image|video video|car car|house house|home house|school school|bank landmark|hospital hospital|heart heart|star star|eye eye|link link|search search|filter filter|key key-round|password key-round|token ticket|idea lightbulb|brain brain|weight scale|balance scale|target target|flag flag|gift gift|bag shopping-bag|box box|layers layers|stack layers'.split('|').map((x) => x.split(' '));

/** How much wider than high a logo is, if that matters. */
const wide = (svg) => {
  const [, , w, h] = /viewBox="([^"]+)"/.exec(svg)[1].split(/[\s,]+/).map(Number);
  return w / h > 1.2 ? { wide: +(w / h).toFixed(1) } : {};
};
/** Made of two or three ordinary words. */
const glued = (k, words, parts = 3) => parts > 1 && Array.from({ length: k.length - 1 }, (_, i) => i + 1).some((i) => (i > 2 || /^(a|i|an|as|at|be|by|do|go|he|if|in|is|it|me|my|no|of|on|or|so|to|up|us|we)$/.test(k.slice(0, i))) && (i < 3 || words.has(k.slice(0, i))) && ((k.length - i > 1 && (words.has(k.slice(i)) || /^(app|api|db|code|repo|config)$/.test(k.slice(i)))) || glued(k.slice(i), words, parts - 1)));

/* ---------- everything together ---------- */
async function make() {
  await fetchAll();
  const ordinary = new Set(JSON.parse(readFileSync(join(RAW, 'words.json'), 'utf8')));
  const { all, say, apart } = techs();
  const logos = {};
  const from = {};
  const report = { flip: [], tile: [], none: [], heavy: [] };
  mkdirSync(OUT, { recursive: true });
  for (const f of readdirSync(OUT)) if (f.endsWith('.svg')) rmSync(join(OUT, f));
  const jobs = [];
  for (const [name, list] of all) jobs.push(async () => {
    const [wanted, how] = (CHOICE.pick[name] ?? '').split(' ');
    const order = wanted ? list.filter((c) => c.from === wanted) : [...list].sort((a, b) => worth(a) - worth(b));
    let best = order[0];
    if (!best || worth(best) >= 200) return void report.heavy.push(name);
    let done = how ? { svg: (how === 'flip' ? flip : tile)(clean(best.svg)), how } : await visible(clean(best.svg));
    // Better an original that can be seen on a dark board than one that we have to change.
    for (const c of order.slice(1)) {
      if ((done && !done.how) || worth(c) > worth(best) + 12) break;
      const other = await visible(clean(c.svg));
      if (other && !other.how) [best, done] = [c, other];
    }
    if (!done) return void report.none.push(name);
    if (done.how) report[done.how].push(name);
    writeFileSync(join(OUT, `${name}.svg`), done.svg);
    from[name] = best.from + (done.how ? ` ${done.how}` : '');
    const names = [...new Set([name, ...(say.get(name) ?? [])])].filter((k) => k && nameOf(k) === name);
    const kind = (k) => (CHOICE.sure.includes(k) ? 'names' : CHOICE.proof.includes(k) ? 'proof' : CHOICE.own.includes(k) || k.length < 3 || ordinary.has(k) ? 'own' : 'names');
    // "=codebase": two ordinary words that only mean this logo when they are written as one.
    logos[name] = { ...wide(done.svg), ...Object.fromEntries(['names', 'proof', 'own'].map((w) => [w, names.filter((k) => kind(k) === w).map((k) => (!apart.has(k) && glued(k, ordinary) ? `=${k}` : k))]).filter(([, l]) => l.length)) };
  });
  for (const [name, c] of clouds()) jobs.push(async () => {
    const done = await visible(c.svg);
    if (!done) return void report.none.push(name);
    if (done.how) report[done.how].push(name);
    writeFileSync(join(OUT, `${name}.svg`), done.svg);
    from[name] = `${c.group}${done.how ? ` ${done.how}` : ''}`;
    logos[name] = { ...wide(done.svg), ...(c.sure.length ? { names: c.sure } : {}), ...(c.here.length ? { here: c.here } : {}) };
  });
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) await job();
  }));
  const lucide = pack('lucide');
  const drawn = Object.fromEntries([...lucide].map(([k, i]) => [k, lines(i.svg)]));
  const { aliases = {} } = JSON.parse(readFileSync(join(RAW, 'packs', 'lucide', 'icons.json'), 'utf8'));
  const other = { ...Object.fromEntries(Object.entries(aliases).map(([k, a]) => [k, a.parent])), ...Object.fromEntries(LINE_SAY.filter(([a]) => !drawn[a])) };
  for (const [k, to] of Object.entries(other)) {
    if (!drawn[to] && other[to]) other[k] = other[to];
    if (!drawn[other[k]]) throw new Error(`No line icon ${to} for ${k}`);
  }
  const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
  /** One line for each symbol, so that a change can be read. */
  const table = (o) => `{\n${Object.entries(sorted(o)).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n')}\n}`;
  writeFileSync(join('engine', 'symbols.json'), `{"logos":${table(logos)},\n"lines":${table(drawn)},\n"other":${table(other)}}\n`);
  writeFileSync(join(RAW, 'from.json'), JSON.stringify(sorted(from), null, 1));
  writeFileSync(join(RAW, 'report.json'), JSON.stringify(report, null, 1));
  console.log(`${Object.keys(logos).length} logos, ${Object.keys(drawn).length} line icons | made light ${report.flip.length}, on a tile ${report.tile.length} | left out: ${report.none.length} empty, ${report.heavy.length} too big: ${[...report.none, ...report.heavy].join(' ')}`);
}

/* ---------- pictures to look at ---------- */
async function sheets(only) {
  const folder = join(RAW, 'sheets');
  mkdirSync(folder, { recursive: true });
  for (const f of readdirSync(folder)) rmSync(join(folder, f));
  const names = readdirSync(OUT).filter((f) => f.endsWith('.svg')).map((f) => f.slice(0, -4)).filter((n) => !only || new RegExp(only).test(n));
  const [across, down, cell] = [22, 12, 88];
  const pages = Array.from({ length: Math.ceil(names.length / (across * down)) }, (_, p) => names.slice(p * across * down, (p + 1) * across * down));
  for (const [p, page] of pages.entries()) {
    const parts = await Promise.all(page.map(async (n, i) => ({
      input: await sharp(readFileSync(join(OUT, `${n}.svg`)), { density: 160, limitInputPixels: false }).resize(54, 54, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer().catch((e) => { throw new Error(`${n}: ${e.message}`); }),
      left: (i % across) * cell + 17, top: Math.floor(i / across) * cell + 6,
    })));
    const text = `<svg xmlns="http://www.w3.org/2000/svg" width="${across * cell}" height="${down * cell}">${page.map((n, i) => `<text x="${(i % across) * cell + cell / 2}" y="${Math.floor(i / across) * cell + 76}" font-family="Arial" font-size="${n.length > 15 ? 8.5 : 10.5}" fill="#c9c7c0" text-anchor="middle">${n.slice(0, 21)}</text>`).join('')}</svg>`;
    await sharp({ create: { width: across * cell, height: down * cell, channels: 3, background: BOARD } }).composite([...parts, { input: Buffer.from(text), left: 0, top: 0 }]).png().toFile(join(folder, `${String(p + 1).padStart(2, '0')}.png`));
  }
  console.log(`${pages.length} sheets in ${folder}`);
}

/** Every drawing that there is for some logos, side by side: to choose one for symbols.pick.json. */
async function choices(names) {
  const { all } = techs();
  const cell = 96;
  const across = 12;
  const parts = [];
  const words = [];
  let row = 0;
  for (const n of names) {
    const list = [...(all.get(n) ?? [])].sort((a, b) => worth(a) - worth(b)).slice(0, across - 1);
    words.push([n, 6, row * cell + 40, 13]);
    for (const [i, c] of list.entries()) {
      const input = await sharp(Buffer.from(clean(c.svg)), { density: 160, limitInputPixels: false }).resize(60, 60, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
      parts.push({ input, left: (i + 1) * cell + 18, top: row * cell + 6 });
      words.push([c.from, (i + 1) * cell + 2, row * cell + 82, 8]);
    }
    row++;
  }
  const text = `<svg xmlns="http://www.w3.org/2000/svg" width="${across * cell}" height="${row * cell}">${words.map(([t, x, y, size]) => `<text x="${x}" y="${y}" font-family="Arial" font-size="${size}" fill="#c9c7c0">${t}</text>`).join('')}</svg>`;
  await sharp({ create: { width: across * cell, height: row * cell, channels: 3, background: BOARD } }).composite([...parts, { input: Buffer.from(text), left: 0, top: 0 }]).png().toFile(join(RAW, 'choices.png'));
}

if (process.argv[2] === 'sheets') await sheets(process.argv[3]);
else if (process.argv[2] === 'choices') await choices(process.argv.slice(3));
else await make();
