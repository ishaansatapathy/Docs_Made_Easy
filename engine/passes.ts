// What an app of somebody gets, like Claude or ChatGPT, so that it may make lessons for them. They sign in with us and say yes, and the app gets a pass. It never sees how they sign in.
// This is OAuth 2.1 for apps that cannot keep a secret: https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization and https://claude.com/docs/connectors/building/authentication and https://developers.openai.com/apps-sdk/build/auth
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { put, type Db, type Step } from './db';

/** Only fingerprints are kept, so nobody can use what stands in the database. line: one yes of the person, with everything that came from it. */
export const PASSES = `
create table if not exists passes (id text primary key, kind text not null, line text not null, who text not null, app text not null, client text not null, home text, proof text, made bigint not null, ends bigint not null, used bigint) without rowid;
create index if not exists passes_who on passes (who);
create index if not exists passes_line on passes (line);
`;
/** code: goes back with the person, and is changed for the other two at once. work: comes with every request. renew: gets new ones. */
type Kind = 'code' | 'work' | 'renew';
interface Row { kind: Kind; line: string; who: string; app: string; client: string; home: string | null; proof: string | null; made: number; ends: number; used: number | null }
export interface Pass { work: string; renew: string; /** How many seconds the first one works. */ seconds: number }
export interface Linked { line: string; app: string; since: number }

const LASTS: Record<Kind, number> = { code: 5 * 60_000, work: 3600_000, renew: 60 * 864e5 };
/** An answer can get lost on its way. For so long the app may ask for it again. */
const AGAIN = 60_000;
const sha = (s: string): string => createHash('sha256').update(s).digest('base64url');

/** Where an app may get its answer. Nobody else can get a pass, whatever a link says and whoever clicks on it. */
export function appOf(home: string): { name: string; host: string; local: boolean } | undefined {
  if (home === 'https://claude.ai/api/mcp/auth_callback') return { name: 'Claude', host: 'claude.ai', local: false };
  // The first one is for servers that say who they are in their answer, like ours. ChatGPT may still take the other one, with a number for each connection.
  if (home === 'https://chatgpt.com/connector_platform_oauth_redirect' || /^https:\/\/chatgpt\.com\/connector\/oauth\/[\w-]{1,100}$/.test(home)) return { name: 'ChatGPT', host: 'chatgpt.com', local: false };
  const url = URL.canParse(home) ? new URL(home) : undefined;
  // A program on their own computer, like Claude Code or Codex. Its port is another one every time.
  const local = url?.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && !url.username && !url.password && !url.hash;
  return local ? { name: SOME_APP, host: url.host, local } : undefined;
}

/** What we call a program on somebody's computer as long as it has not said its name. */
export const SOME_APP = 'An app on your computer';
/** The name that a program gives itself. Anybody can say anything, so only these names are believed, and they decide nothing: they are only shown. */
export const callsItself = (name = ''): string | undefined => (/claude.?code/i.test(name) ? 'Claude Code' : /codex/i.test(name) ? 'Codex' : undefined);
/** An app gets a number when it says hello. Its name is a part of it, so that we do not have to keep it. */
export const clientId = (name?: string): string => `${callsItself(name)?.toLowerCase().replace(' ', '-') ?? 'app'}.${randomUUID()}`;

export class Passes {
  private db: Db;
  constructor(db: Db) {
    this.db = db;
  }
  private make(kind: Kind, now: number, row: Pick<Row, 'line' | 'who' | 'app' | 'client'> & Partial<Row>): { secret: string; steps: Step[] } {
    const secret = randomBytes(32).toString('base64url');
    const { line, who, app, client, home = null, proof = null } = row;
    return { secret, steps: put('passes', ['id', 'kind', 'line', 'who', 'app', 'client', 'home', 'proof', 'made', 'ends'], [[sha(secret), kind, line, who, app, client, home, proof, now, now + LASTS[kind]]]) };
  }
  /** The person has said yes. proof: the fingerprint of a word that only this app knows. */
  async allow(o: { who: string; app: string; client: string; home: string; proof: string }, now = Date.now()): Promise<string> {
    const { secret, steps } = this.make('code', now, { ...o, line: randomBytes(12).toString('hex') });
    await this.db.whole([{ sql: 'delete from passes where ends < ?', values: [now] }, ...steps]);
    return secret;
  }
  /** Changes a code for a pass. word: what the proof was made from. */
  async trade(code: string, o: { client: string; home: string; word: string }, now = Date.now()): Promise<Pass | undefined> {
    const row = await this.use('code', code, now, 0);
    return row && row.client === o.client && row.home === o.home && row.proof === sha(o.word) ? this.give(row, now) : undefined;
  }
  /** Changes an old pass for a new one. */
  async renew(secret: string, client: string, now = Date.now()): Promise<Pass | undefined> {
    const row = await this.use('renew', secret, now, AGAIN);
    return row?.client === client ? this.give(row, now) : undefined;
  }
  /** Each of them works once. If one comes a second time, somebody has stolen it: then the whole line ends. */
  private async use(kind: Kind, secret: string, now: number, again: number): Promise<Row | undefined> {
    const id = sha(secret);
    const first = await this.db.run('update passes set used = ? where id = ? and kind = ? and used is null', now, id, kind);
    const [row] = await this.db.all<Row>('select * from passes where id = ? and kind = ?', id, kind);
    if (!row || Number(row.ends) <= now) return undefined;
    if (first || now - Number(row.used) < again) return row;
    await this.db.run('delete from passes where line = ?', row.line);
    return undefined;
  }
  private async give(row: Row, now: number): Promise<Pass> {
    const [work, renew] = [this.make('work', now, row), this.make('renew', now, row)];
    await this.db.whole([{ sql: 'delete from passes where ends < ?', values: [now] }, ...work.steps, ...renew.steps]);
    return { work: work.secret, renew: renew.secret, seconds: LASTS.work / 1000 };
  }
  /** Who has given this pass, as long as it works. */
  async holder(secret: string, now = Date.now()): Promise<{ who: string; client: string; app: string; line: string; ends: number } | undefined> {
    const [row] = await this.db.all<Row>("select who, client, app, line, ends from passes where id = ? and kind = 'work' and ends > ?", sha(secret), now);
    return row && { who: row.who, client: row.client, app: row.app, line: row.line, ends: Number(row.ends) };
  }
  /** The apps that somebody has said yes to. */
  async list(who: string, now = Date.now()): Promise<Linked[]> {
    const rows = await this.db.all<{ line: string; app: string; since: number }>("select line, app, min(made) as since from passes where who = ? and kind <> 'code' and ends > ? group by line, app order by since desc", who, now);
    return rows.map((r) => ({ ...r, since: Number(r.since) }));
  }
  /** The program has said its name now. */
  async name(line: string, app: string): Promise<void> {
    await this.db.run('update passes set app = ? where line = ?', app, line);
  }
  /** Takes the yes back. */
  async cut(who: string, line: string): Promise<void> {
    await this.db.run('delete from passes where who = ? and line = ?', who, line);
  }
}

/** What an app sends along with the person. */
export const Ask = z.object({
  response_type: z.literal('code'), client_id: z.string().min(1).max(500), redirect_uri: z.string().max(500), code_challenge: z.string().regex(/^[\w-]{43}$/), code_challenge_method: z.literal('S256'), state: z.string().max(2000).optional(), resource: z.string().max(500).optional(),
});
export type Ask = z.infer<typeof Ask>;
