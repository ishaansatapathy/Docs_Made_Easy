// Fetches pages from the internet, and only from there: a link from a user never reaches this computer or a private network.
import { lookup } from 'node:dns';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { Agent, fetch } from 'undici';

const PRIVATE = new BlockList();
for (const net of ['0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16', '172.16.0.0/12', '192.0.0.0/24', '192.0.2.0/24', '192.168.0.0/16', '198.18.0.0/15', '198.51.100.0/24', '203.0.113.0/24', '224.0.0.0/4', '240.0.0.0/4']) {
  const [ip, bits] = net.split('/');
  PRIVATE.addSubnet(ip!, Number(bits));
}
for (const net of ['::/127', '64:ff9b::/96', '64:ff9b:1::/48', '100::/64', '2001::/23', '2001:db8::/32', '2002::/16', 'fc00::/7', 'fe80::/10', 'ff00::/8']) {
  const [ip, bits] = net.split('/');
  PRIVATE.addSubnet(ip!, Number(bits), 'ipv6');
}
/** Only for tests with a server on this computer. */
const LOCAL = process.env.ENGINE_ALLOW_LOCAL === '1';
export const isPrivate = (ip: string): boolean => !LOCAL && PRIVATE.check(ip, isIP(ip) === 6 ? 'ipv6' : 'ipv4');

/** A reason the reader can be told. */
export class Refused extends Error {}

/** Looks at every address of a name at the moment of connecting, so that a name cannot change its address in between. */
const careful: LookupFunction = (host, options, done) => {
  lookup(host, { ...options, all: true }, (error, list) => {
    if (error) return done(error, '', 0);
    if (!list.length || list.some((a) => isPrivate(a.address))) return done(new Refused('This link points to a private network.'), '', 0);
    return options.all ? done(null, list) : done(null, list[0]!.address, list[0]!.family);
  });
};
const agent = new Agent({ connect: { lookup: careful, timeout: 12_000 }, connections: 8, headersTimeout: 25_000, bodyTimeout: 25_000 });

/** Reads a link the way people type it. */
export function link(text: string): URL {
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z\d+.-]*:/i.test(text.trim()) && !/^[\w.-]+:\d+/.test(text.trim()) ? text.trim() : `https://${text.trim()}`);
  } catch {
    throw new Refused('That is not a link.');
  }
  if (!/^https?:$/.test(url.protocol)) throw new Refused('Only links that start with http or https can be read.');
  if (url.username || url.password) throw new Refused('Links with a password in them are not read.');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (!LOCAL && (isIP(host) ? isPrivate(host) : !host.includes('.') || /\.(local|internal|localhost|home|lan)$/i.test(host))) throw new Refused('This link points to a private network.');
  url.hash = '';
  return url;
}

export interface Got { url: string; status: number; type: string; body: Buffer; etag?: string; modified?: string }
const AGENT = 'Mozilla/5.0 (compatible; docs-reader/1.0)';
const later = (ms: number): Promise<void> => new Promise((ok) => setTimeout(ok, ms));

/** Gets one address. Redirects are followed by hand, so that every stop is checked. most: the biggest answer in bytes. */
export async function get(address: string, { most = 8e6, headers = {} as Record<string, string>, tries = 2 } = {}): Promise<Got> {
  let url = link(address);
  for (let hop = 0; hop < 7; hop++) {
    let res;
    try {
      res = await fetch(url, { dispatcher: agent, redirect: 'manual', signal: AbortSignal.timeout(40_000), headers: { 'user-agent': AGENT, accept: 'text/html,application/xhtml+xml,application/pdf,text/plain;q=0.9,application/xml;q=0.9,*/*;q=0.5', 'accept-language': 'en', ...headers } });
    } catch (e) {
      const why = (e as Error).cause ?? e;
      if (why instanceof Refused) throw why;
      if (tries > 1) return later(700).then(() => get(address, { most, headers, tries: tries - 1 }));
      throw new Refused(`${url.hostname} did not answer.`);
    }
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      await res.body?.cancel();
      url = link(new URL(res.headers.get('location')!, url).href);
      continue;
    }
    if ((res.status === 429 || res.status === 503) && tries > 1) {
      await res.body?.cancel();
      await later(Math.min(12, Number(res.headers.get('retry-after')) || 3) * 1000);
      return get(url.href, { most, headers, tries: tries - 1 });
    }
    const parts: Uint8Array[] = [];
    let size = 0;
    for await (const part of res.body ?? []) {
      size += (part as Uint8Array).length;
      if (size > most) throw new Refused(`This file is bigger than ${Math.round(most / 1e6)} MB.`);
      parts.push(part as Uint8Array);
    }
    const [etag, modified] = [res.headers.get('etag'), res.headers.get('last-modified')];
    return { url: url.href, status: res.status, type: (res.headers.get('content-type') ?? '').toLowerCase(), body: Buffer.concat(parts), ...(etag ? { etag } : {}), ...(modified ? { modified } : {}) };
  }
  throw new Refused('This link goes round in circles.');
}
/** The text of an answer, or nothing if there is none. */
export const text = (address: string, most?: number): Promise<string | undefined> =>
  get(address, { ...(most ? { most } : {}), tries: 1 }).then((r) => (r.status === 200 ? r.body.toString('utf8') : undefined)).catch(() => undefined);

/** What a site allows robots to read. The longest rule that fits decides. */
export async function robots(origin: string): Promise<{ allowed: (url: string) => boolean; maps: string[] }> {
  const file = (await text(`${origin}/robots.txt`, 5e5)) ?? '';
  const rules: { mine: boolean; allow: boolean; rule: RegExp; long: number }[] = [];
  const maps: string[] = [];
  let group: string[] = [];
  let open = false;
  for (const line of /<html/i.test(file) ? [] : file.split(/\r?\n/)) {
    const [, key, value] = /^\s*([\w-]+)\s*:\s*([^#]*)/.exec(line) ?? [];
    if (!key || value === undefined) continue;
    const v = value.trim();
    if (/^sitemap$/i.test(key)) maps.push(v);
    else if (/^user-agent$/i.test(key)) {
      group = open ? [...group, v.toLowerCase()] : [v.toLowerCase()];
      open = true;
    } else if (/^(dis)?allow$/i.test(key)) {
      open = false;
      const mine = group.some((g) => g === 'docs-reader');
      if (v && (mine || group.includes('*'))) rules.push({ mine, allow: /^allow$/i.test(key), long: v.length, rule: new RegExp(`^${v.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*').replace(/\\\$$/, '$')}`) });
    } else open = false;
  }
  const own = rules.some((r) => r.mine) ? rules.filter((r) => r.mine) : rules;
  return {
    maps,
    allowed: (url) => {
      const { pathname, search } = new URL(url);
      const best = own.filter((r) => r.rule.test(pathname + search)).sort((a, b) => b.long - a.long || Number(b.allow) - Number(a.allow))[0];
      return best?.allow ?? true;
    },
  };
}
