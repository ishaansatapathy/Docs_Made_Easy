// Finds the symbol for a thing on the board: the real logo of a technology, or a line icon for everything else.
// A wrong logo is worse than none. A name that is also an ordinary word, like Go or Express, needs a proof from the docs.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Pic } from '../lib/class/types';

/**
 * What a logo is called. The file is made by pipeline/symbols.mjs, "=codebase" there means: only written as one word.
 * names: can only mean this. proof: also an ordinary word, so the docs have to use it as a name. own: counts only on the website of this technology.
 * here: a part of a cloud, in docs about this cloud.
 */
interface Logo { names?: string[]; proof?: string[]; own?: string[]; here?: string[]; wide?: number }
type Names = Map<string, string>;
interface Index { logos: Map<string, Logo>; lines: Map<string, string[]>; other: Names; sure: Names; proof: Names; own: Names; here: Map<string, Names>; oneWord: Set<string> }

const keyOf = (s: string): string => s.toLowerCase().replace(/\+/g, 'p').replace(/#/g, 'sharp').replace(/^\.net/, 'dotnet').replace(/[^\p{L}\p{N}]/gu, '');
let kept: Index | undefined;
function book(): Index {
  if (kept) return kept;
  const b = JSON.parse(readFileSync(join(process.cwd(), 'engine', 'symbols.json'), 'utf8')) as { logos: Record<string, Logo>; lines: Record<string, string[]>; other: Record<string, string> };
  // Maps, because "constructor" is a word too, and every plain object has one.
  const out: Index = { logos: new Map(Object.entries(b.logos)), lines: new Map(Object.entries(b.lines)), other: new Map(Object.entries(b.other)), sure: new Map(), proof: new Map(), own: new Map(), here: new Map(), oneWord: new Set() };
  const put = (to: Names, names: string[] | undefined, logo: string): void => names?.forEach((n) => {
    const key = n.replace('=', '');
    if (key !== n) out.oneWord.add(key);
    if (!to.has(key)) to.set(key, logo);
  });
  for (const [logo, l] of out.logos) {
    put(out.sure, l.names, logo);
    put(out.proof, l.proof, logo);
    put(out.own, l.own, logo);
    const cloud = logo.split('-')[0]!;
    if (l.here) put(out.here.get(cloud) ?? out.here.set(cloud, new Map()).get(cloud)!, l.here, logo);
  }
  return (kept = out);
}

const pairs = (s: string): Map<string, string> => new Map(s.split('|').flatMap((x) => {
  const [to = '', ...names] = x.split(' ');
  return names.map((n): [string, string] => [n, to]);
}));
/** Names of languages behind pieces of code that are no ending of a file and also mean something else. */
const LANGS = pairs('dart dart|swift swift|neo4j cypher|terraform hcl|webassembly wast|postgresql pgsql');
/** Files say what they are by their ending, some by their whole name. */
const ENDINGS = pairs('javascript js mjs cjs|typescript ts mts|react jsx tsx|webassembly wasm wat|c c h|cpp cpp cc cxx hpp|csharp cs|rust rs|go go|python py|java java jar|kotlin kt|ruby rb|php php|swift swift|html html htm|css css|sass scss sass|vue vue|svelte svelte|json json|yaml yml yaml|toml toml|markdown md|mdx mdx|bash sh bash|terraform tf|graphql graphql gql|prisma prisma|jupyter ipynb|xml xml|svg svg|lua lua|r r|dart dart|elixir ex exs|scala scala|haskell hs|perl pl|julia jl|solidity sol|zig zig');
const FILES = pairs('npm package.json package-lock.json|docker docker-compose.yml docker-compose.yaml compose.yml compose.yaml .dockerignore|rust cargo.toml cargo.lock|go go.mod go.sum|python requirements.txt pyproject.toml|maven pom.xml|gradle build.gradle|typescript tsconfig.json|nextjs next.config.js next.config.ts|vite vite.config.js vite.config.ts|webpack webpack.config.js|git .gitignore .gitattributes|dotenv .env|ruby gemfile|nginx nginx.conf|yarn yarn.lock|tailwindcss tailwind.config.js');
/** Commands. The word alone would say nothing: "go to", "cargo". */
const COMMANDS: [RegExp, string][] = [
  [/^node (-|\S+\.\w)/, 'nodejs'], [/^go (run|build|mod|get|install|test|fmt|vet|work|tool|version)\b/, 'go'], [/^cargo (run|build|new|test|check|add|init|install|doc|fmt|clippy|update|publish)\b/, 'rust'],
  [/^pip3? (install|freeze|list)/, 'python'], [/^yarn (add|install|dev|build|start|run|create|dlx)\b/, 'yarn'], [/^bun (add|install|dev|build|run|create|x)\b/, 'bun'], [/^composer (require|install|update|create)/, 'composer'],
  [/^(javac|java -)/, 'java'], [/^(emcc|em\+\+|wasm-)/, 'webassembly'], [/^(g\+\+|gcc) /, 'gcc'], [/^brew (install|update)/, 'homebrew'], [/^(mvn|mvnw) /, 'maven'], [/^aws \w/, 'aws'],
];
/** Short names that only count when the docs use the long one. The third says when they mean something else. */
const SHORT = new Map<string, [logo: string, long: RegExp, not?: RegExp]>(Object.entries({
  node: ['nodejs', /\bNode\.js\b/, /\b(graphs?|trees?|relationships?|linked lists?|clusters?|DOM)\b/], next: ['nextjs', /\bNext\.js\b/], nest: ['nestjs', /\bNest(JS|\.js)\b/], three: ['threejs', /\bThree\.js\b/],
}));
/** Words that may stand next to the name of a technology without changing what the thing is. */
const KINDS = new Set('app apps application applications server servers service services code program programs project projects process runtime engine compiler interpreter toolchain language file files script scripts module modules package packages library libraries client driver api apis sdk cli docs documentation framework container containers image images database db instance function functions handler handlers router route routes middleware component components hook hooks developer developers core plugin plugins repo repository tool tools binary website site frontend backend test tests'.split(' '));
const BESIDE = new Set([...KINDS, ...'a an the your my our one this that old new plain normal simple small big same any every other first second third latest stable native local remote real single main team ecosystem community version web source world way world\'s command commands installer generator template vm object method methods class classes request response'.split(' ')]);
/** Ordinary words, but nobody means anything else with "React component" or "Go program". */
const FAMOUS = new Set('react go express swift slack electron spring windows oracle bun yarn unity excel spark snowflake notion zoom dart julia gin node'.split(' '));
/** After one of these, the word before it is a verb: "go to", "express your". */
const VERB = /^(to|your|my|the|a|an|on|off|up|down|back|with|into|out|it|this|that|and|or|for|from|in|of|by|as|at|is|are|if|when|then|now|here|there|all|each|every|again|ahead|through|over|home|online|faster|forward|live|straight|wrong|well)$/i;
const NOT = /^(no|not|without|non|never|instead|except|replaces?)$/i;
/** Two things in one box. */
const BOTH = /\s(or|and|vs\.?|versus|&|\+)\s/i;

/** Line icons for things that are no technology, by the last word or the last two words of their name. */
const THINGS = pairs('user user person visitor customer friend guest|users users people customers friends|graduation-cap student|presentation teacher|user-round-cog developer programmer|app-window browser window tab user_agent|server server backend host|database database db|file-text file document doc pdf page article|folder folder directory|file-code script|square-terminal terminal console shell cli command_line|smartphone phone mobile|laptop laptop computer machine pc|globe internet web website|cloud cloud|lock-keyhole lock password secret|key-round key|ticket access_token refresh_token auth_token bearer_token session_token api_token jwt|cookie cookie cookies|mail email mail|message-square message chat|bell notification alert|layers stack|gallery-horizontal-end queue|repeat loop|database-zap cache|memory-stick memory ram|cpu cpu processor chip|hard-drive disk drive storage file_system|timer timer timeout|clock clock|calendar calendar|settings settings config configuration|package package library module dependency|square-function function callback|braces object json|list list array|table table spreadsheet|image image picture photo|video video|music music|bug bug|triangle-alert warning|circle-x error exception|flask-conical test tests|search search|funnel filter|download download|upload upload|shopping-cart cart|store shop|credit-card card payment|landmark bank|house house|car car|bus bus|train-front train|plane plane flight|ship ship|truck truck delivery|container container|book-open book|notebook-pen notebook|cooking-pot kitchen|chef-hat chef cook|concierge-bell waiter|utensils restaurant food|coffee tea chai coffee|pizza pizza|network graph tree|link link url|bot robot bot agent|brain llm ai_model language_model|scroll-text log logs|door-open door gateway|shield guard|brick-wall-fire firewall|rocket deployment launch|hammer build builder|binary binary bytes|hash number|wifi wifi|printer printer|camera camera|mic microphone|volume-2 speaker|gamepad-2 game|factory factory|building-2 office company|hospital hospital|school school|warehouse warehouse|lightbulb idea bulb|circle-help question|gift gift|tag tag|flag flag');
/** Words that mean something else in docs that speak about these things: the image of a container is no photo. */
const ELSE = new Map(Object.entries({ image: /\b(docker|container|base|parent) images?\b/i, container: /\b(flex|grid|CSS|component|props|std::|vector<|iterators?)\b/, card: /\b(component|CSS|props)\b/, table: /\b(routing|hash) table\b/i }));
/** Names of icons that writers use, for the icon that we have. */
const TAGS = pairs('file-text doc|database db|sparkles spark ai|square-terminal terminal|cpu chip|app-window browser|settings gear|smartphone phone|gallery-horizontal-end queue|package package|lock-keyhole lock');

/** Matches no website, also not the empty one of a file that somebody uploads. */
const NOWHERE = /(?!)/;
/** Which clouds a text is about: by its website, or by how often it names them. */
const CLOUDS: [string, RegExp, RegExp, number][] = [
  ['aws', /(^|\.)aws\./, /\b(AWS|Amazon Web Services)\b/g, 2], ['gcp', /^cloud\.google\./, /\b(Google Cloud|GCP)\b/g, 2], ['k8s', /kubernetes|k8s/, /\b(Kubernetes|kubectl|K8s)\b/g, 2],
  ['oci', NOWHERE, /\b(Oracle Cloud|OCI)\b/g, 2], ['net', NOWHERE, /\b(VLANs?|OSPF|BGP|EIGRP|subnet masks?|network switch(es)?|default gateway|MAC address(es)?|Cisco)\b/g, 3],
];
/** The words of a name. "C++", "Node.js" and "docker-compose" stay in one piece. */
const tokens = (text: string): string[] => text.split(/[\s/\\,()[\]{}:;|&→"“”!?=<>]+/).map((w) => w.replace(/['’]s$|[.'’`*]+$/g, '').replace(/^['‘`*]+/, '')).filter((w) => keyOf(w));
const upper = (w: string): string => w.charAt(0).toUpperCase() + w.slice(1);

/** Whether a word behind # names a symbol. Everything else, like "#top", is a text. */
export function isSymbol(tag: string): boolean {
  const b = book();
  const t = tag.toLowerCase();
  const key = keyOf(t);
  return !/^\d/.test(t) && (TAGS.has(t) || b.lines.has(t) || b.other.has(t) || b.logos.has(t) || SHORT.has(key) || b.sure.has(key) || b.proof.has(key));
}

/** Somebody types the name of a tool and nothing around it. Then every name counts, also one that is an ordinary word, and "Pod" can only be the one of Kubernetes. */
export function tool(name: string): Pic | undefined {
  const b = book();
  const words = tokens(name);
  const key = keyOf(words.join(''));
  // "Pod 2" is a pod.
  const bare = keyOf(words.filter((w) => !/^\d+$/.test(w)).join(''));
  const part = ['aws', 'k8s', 'gcp', 'oci', 'net'].map((cloud) => b.here.get(cloud)?.get(bare)).find(Boolean);
  const logo = b.sure.get(key) ?? SHORT.get(key)?.[0] ?? b.proof.get(key) ?? b.own.get(key) ?? (words.length === 1 && THINGS.has(key) ? undefined : part);
  if (!logo) return symbols({ page: '', docs: '', text: '' }).of(name);
  const wide = b.logos.get(logo)?.wide;
  return { logo, ...(wide ? { wide } : {}) };
}

export interface About { /** The address of the page. */ page: string; /** The name of the docs. */ docs: string; /** What this lesson teaches from. */ text: string }
export interface Symbols { /** The symbol of a thing. tag: the one that the writer wants. */ of: (name: string, tag?: string) => Pic | undefined; /** The logo of a programming language, as docs write it behind their code. */ lang: (name: string) => Pic | undefined }
/** Knows which symbols fit to these docs. */
export function symbols(about: About): Symbols {
  const b = book();
  const host = /^https?:\/\/([^/:]+)/.exec(about.page)?.[1]?.toLowerCase() ?? '';
  // "doc.rust-lang.org" speaks for rust, "chaijs.com" for chai, "getbootstrap.com" for bootstrap.
  const site = new Set(host.split('.').slice(0, -1).flatMap((p) => [keyOf(p), ...p.split('-'), p.replace(/^(get|use|try)(?=\w{3})|(?<=\w{3})(js|lang|db|project|hq)$/g, '')]).filter((p) => !/^(www|docs?|developers?|learn|api|help|support|guides?|dev|app|github|gitlab|readthedocs|co|com)$/.test(p)));
  const named = new Set(tokens(about.docs).filter((w) => /^\p{Lu}/u.test(w)).map(keyOf));
  const cloud = CLOUDS.map(([name, where, word, least]) => ({ name, n: where.test(host) ? 1e6 : (about.text.match(word)?.length ?? 0), least })).filter((c) => c.n >= c.least).sort((x, y) => y.n - x.n)[0]?.name;
  const here = cloud ? b.here.get(cloud) : undefined;
  const logo = (name: string): Pic => {
    const wide = b.logos.get(name)?.wide;
    return { logo: name, ...(wide ? { wide } : {}) };
  };
  /** Every name of a logo. */
  const all = (name: string): string[] => (['names', 'proof', 'own'] as const).flatMap((k) => (b.logos.get(name)?.[k] ?? []).map((n) => n.replace('=', '')));

  /** The docs are from this technology itself. */
  const isSite = (name: string): boolean => all(name).some((n) => site.has(n));
  /** The docs write it like a name: "the Express app", "in Go". Titles do not count, there every word can be big. */
  const isName = (word: string): boolean => new RegExp(`(?<=\\b[a-z][\\w'’-]*,? )${upper(word).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?= [a-z(]|[.,;)]|$)`, 'mu').test(about.text);
  const proven = (name: string, word: string): boolean => isSite(name) || all(name).some((n) => named.has(n)) || isName(word);

  /** One name of one to four words, that can only mean one thing. */
  const known = (words: string[]): string | undefined => {
    const key = keyOf(words.join(''));
    if (key === 'canvas' || (words.length > 1 && b.oneWord.has(key))) return undefined;
    const one = /[^su]s$/.test(key) && key.length > 3 ? key.slice(0, -1) : key;
    return b.sure.get(key) ?? here?.get(key) ?? b.sure.get(one) ?? here?.get(one);
  };
  const fileOf = (w: string): string | undefined => FILES.get(w.toLowerCase()) ?? (/[\w-]\.\w+$/.test(w) ? ENDINGS.get(w.split('.').at(-1)!.toLowerCase()) : undefined);
  const find = (name: string): string | undefined => {
    // A command is written in small letters, so "AWS Lambda" is none.
    const command = COMMANDS.find(([r]) => r.test(name.replace(/^\$ /, '')))?.[1];
    if (command) return command;
    const words = tokens(name);
    if (!words.length || words.length > 6 || words.some((w) => NOT.test(w)) || BOTH.test(name)) return undefined;
    const hits: { logo: string; sure: boolean }[] = [];
    for (let i = 0; i < words.length;) {
      let n = Math.min(4, words.length - i);
      while (n && !known(words.slice(i, i + n))) n--;
      const w = words[i]!;
      const parts = n ? [] : w.split(/[-_]/);
      const hit = n ? known(words.slice(i, i + n)) : (fileOf(w) ?? (parts.length > 1 ? parts.map((p) => known([p])).find(Boolean) : undefined));
      if (hit && !hits.some((h) => h.logo === hit)) hits.push({ logo: hit, sure: all(hit).includes(keyOf(words.slice(i, i + Math.max(1, n)).join(''))) });
      i += Math.max(1, n);
    }
    // "AWS S3 bucket": the service says more than its cloud, and a full name more than a part.
    const own = hits.filter((h) => !(h.logo === 'aws' && hits.some((o) => o.logo.startsWith('aws-'))) && !(h.logo === 'kubernetes' && hits.some((o) => o.logo.startsWith('k8s-'))) && !(h.logo === 'googlecloud' && hits.some((o) => o.logo.startsWith('gcp-'))));
    const best = own.length > 1 && own.every((h) => h.logo.includes('-')) ? own.filter((h) => h.sure) : own;
    if (hits.length) return best.length === 1 ? best[0]!.logo : undefined;
    // An ordinary word: it has to be the whole name, and the docs have to know it as a name.
    const core = words.flatMap((w) => w.split(/[-_]/)).filter((w) => w && !BESIDE.has(w.toLowerCase()) && !/^v?\d/.test(w));
    if (!core.length || core.length > 2 || (words[1] && core[0] === words[0] && VERB.test(words[1]))) return undefined;
    const key = keyOf(core.join(''));
    const famous = FAMOUS.has(key) && /^\p{Lu}/u.test(core[0]!) && words.some((w) => KINDS.has(w.toLowerCase()));
    const short = core.length === 1 ? SHORT.get(key) : undefined;
    if (short) return isSite(short[0]) || (words.length > 1 && (famous || short[1].test(about.text)) && !short[2]?.test(about.text)) ? short[0] : undefined;
    const maybe = b.proof.get(key) ?? b.own.get(key);
    if (!maybe) return undefined;
    return (b.proof.get(key) === maybe ? famous || proven(maybe, core.join(' ')) : isSite(maybe)) ? maybe : undefined;
  };
  const line = (name?: string): Pic | undefined => {
    const lines = name && (b.lines.get(name) ?? b.lines.get(b.other.get(name) ?? ''));
    return lines ? { lines } : undefined;
  };
  const thing = (name: string): Pic | undefined => {
    const words = tokens(name);
    if (/^\$ |\s--?[a-z]/.test(name)) return line('square-terminal');
    if (/^(https?:|localhost\b)/.test(name)) return line('globe');
    if (words.length > 3 || words.some((w) => NOT.test(w)) || BOTH.test(name)) return undefined;
    const [before = '', last = ''] = words.slice(-2).length > 1 ? words.slice(-2).map((w) => w.toLowerCase()) : ['', words.at(-1)?.toLowerCase()];
    return line(THINGS.get(`${before}_${last}`) ?? (ELSE.get(last)?.test(about.text) ? undefined : THINGS.get(last)));
  };
  /** What the writer asks for. Its word counts more than ours, but a line icon with this name comes before a logo that nobody has proven. */
  const tagged = (tag: string): Pic | undefined => {
    const t = tag.toLowerCase();
    const key = keyOf(t);
    const sure = b.logos.has(t) && t.includes('-') ? t : (known([t]) ?? find(tag));
    if (sure) return logo(sure);
    const drawn = line(TAGS.get(t)) ?? line(t);
    if (drawn) return drawn;
    const maybe = b.proof.get(key) ?? SHORT.get(key)?.[0];
    return maybe ? logo(maybe) : undefined;
  };
  return {
    of: (name, tag) => {
      const wanted = tag ? tagged(tag) : undefined;
      const real = find(name);
      // The real logo of what stands on the box is better than a general picture.
      return wanted && ('logo' in wanted || !real) ? wanted : real ? logo(real) : (wanted ?? thing(name));
    },
    lang: (name) => {
      const n = name.toLowerCase();
      if (/^(sh|shell|console|terminal|shell-session|shellsession|zsh|cmd|bat|plain|text|txt)$/.test(n)) return /^(plain|text|txt)$/.test(n) ? undefined : line('square-terminal');
      const found = ENDINGS.get(n) ?? b.sure.get(keyOf(n)) ?? LANGS.get(n);
      return found ? logo(found) : /sql$/.test(n) ? line('database') : undefined;
    },
  };
}
