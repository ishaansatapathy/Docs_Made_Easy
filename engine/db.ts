// Where the database is: a file on this computer, or a Postgres server like Neon. The rest of the engine speaks one SQL, the few differences are only known here.
import { backup, DatabaseSync } from 'node:sqlite';
import type { Pool } from 'pg';

export type Value = string | number | null;
export interface Step { sql: string; values: Value[] }
export interface Db {
  readonly kind: 'file' | 'server';
  all<T>(sql: string, ...values: Value[]): Promise<T[]>;
  /** Gives back how many rows are different now. */
  run(sql: string, ...values: Value[]): Promise<number>;
  /** All of it or nothing. */
  whole(steps: Step[]): Promise<void>;
  /** The sections of these docs that fit the words best. */
  find(doc: string, words: string[], most: number): Promise<string[]>;
  /** A copy in one file. A server makes its own copies. */
  copyTo(file: string): Promise<void>;
  close(): Promise<void>;
}

/** Rows that go in together. keys: a row that is there already gets the new values. Many rows travel at once, because every trip to a server takes time. */
export function put(table: string, columns: string[], rows: Value[][], keys?: string[]): Step[] {
  const out: Step[] = [];
  const rest = columns.filter((c) => !keys?.includes(c));
  const again = !keys ? '' : ` on conflict (${keys.join(', ')}) do ${rest.length ? `update set ${rest.map((c) => `${c} = excluded.${c}`).join(', ')}` : 'nothing'}`;
  for (let i = 0; i < rows.length; i += 100) {
    const part = rows.slice(i, i + 100);
    out.push({ sql: `insert into ${table} (${columns.join(', ')}) values ${part.map((r) => `(${r.map(() => '?').join(', ')})`).join(', ')}${again}`, values: part.flat() });
  }
  return out;
}

export class FileDb implements Db {
  readonly kind = 'file';
  private db: DatabaseSync;
  constructor(file: string, tables: string) {
    this.db = new DatabaseSync(file);
    this.db.exec('pragma journal_mode = wal; pragma synchronous = normal; pragma busy_timeout = 4000;');
    this.db.exec(`${tables}\ncreate virtual table if not exists words using fts5 (text, section unindexed, doc unindexed, tokenize = 'porter unicode61');`);
  }
  async all<T>(sql: string, ...values: Value[]): Promise<T[]> {
    // Plain objects, like the ones from a server.
    return this.db.prepare(sql).all(...values).map((r) => ({ ...r })) as T[];
  }
  async run(sql: string, ...values: Value[]): Promise<number> {
    return Number(this.db.prepare(sql).run(...values).changes);
  }
  /** Without a pause in between: there is only one connection, and nobody else may get into the middle. */
  async whole(steps: Step[]): Promise<void> {
    this.db.exec('begin immediate');
    try {
      for (const { sql, values } of steps) this.db.prepare(sql).run(...values);
      this.db.exec('commit');
    } catch (e) {
      this.db.exec('rollback');
      throw e;
    }
  }
  async find(doc: string, words: string[], most: number): Promise<string[]> {
    return (await this.all<{ section: string }>('select section from words where words match ? and doc = ? order by bm25(words) limit ?', words.map((t) => `"${t}"`).join(' OR '), doc, most)).map((h) => h.section);
  }
  async copyTo(file: string): Promise<void> {
    await backup(this.db, file);
  }
  async close(): Promise<void> {
    this.db.close();
  }
}

/** One connection to a Postgres server. */
export interface Line { query(sql: string, values?: unknown[]): Promise<{ rows: unknown[]; rowCount?: number | null | undefined }> }
export interface Lines extends Line {
  /** Keeps one line for the whole work. */
  alone<T>(work: (line: Line) => Promise<T>): Promise<T>;
  end(): Promise<void>;
}
export class ServerDb implements Db {
  readonly kind = 'server';
  private lines: Lines;
  private tables: string;
  private made: Promise<void> | undefined;
  constructor(lines: Lines, tables: string) {
    this.lines = lines;
    this.tables = `${tables.replaceAll(' without rowid', '')}
create table if not exists words (section text primary key, doc text not null, text text not null, find tsvector generated always as (to_tsvector('english', text)) stored);
create index if not exists words_doc on words (doc);
create index if not exists words_find on words using gin (find);`;
  }
  private inside<T>(work: (line: Line) => Promise<T>): Promise<T> {
    return this.lines.alone(async (line) => {
      await line.query('begin');
      try {
        const out = await work(line);
        await line.query('commit');
        return out;
      } catch (e) {
        await line.query('rollback').catch(() => undefined);
        throw e;
      }
    });
  }
  /** Makes the tables before the first question. If two servers start at the same moment, one waits for the other. */
  private ready(): Promise<void> {
    this.made ??= this.inside(async (line) => {
      await line.query('select pg_advisory_xact_lock(5180)');
      for (const t of this.tables.split(';').map((s) => s.trim()).filter(Boolean)) await line.query(t);
    }).catch((e: unknown) => {
      // The next question tries again.
      this.made = undefined;
      throw e;
    });
    return this.made;
  }
  private static sql(sql: string): string {
    let n = 0;
    return sql.replace(/\?(\d*)/g, (_, nr: string) => `$${nr || ++n}`);
  }
  /** Postgres cannot keep the character zero in a text. */
  private static clean = (values: Value[]): Value[] => values.map((v) => (typeof v === 'string' ? v.replaceAll('\0', '') : v));
  async all<T>(sql: string, ...values: Value[]): Promise<T[]> {
    await this.ready();
    return (await this.lines.query(ServerDb.sql(sql), ServerDb.clean(values))).rows as T[];
  }
  async run(sql: string, ...values: Value[]): Promise<number> {
    await this.ready();
    return (await this.lines.query(ServerDb.sql(sql), ServerDb.clean(values))).rowCount ?? 0;
  }
  async whole(steps: Step[]): Promise<void> {
    await this.ready();
    await this.inside(async (line) => {
      for (const { sql, values } of steps) await line.query(ServerDb.sql(sql), ServerDb.clean(values));
    });
  }
  /** A word that stands in few sections counts more, like in the search of the file. */
  async find(doc: string, words: string[], most: number): Promise<string[]> {
    await this.ready();
    const { rows } = await this.lines.query(`
      with asked as (select n, plainto_tsquery('english', word) as q from unnest($2::text[]) with ordinality as x (word, n)),
        hits as (select w.section, a.n, ts_rank(w.find, a.q, 1) as fits from asked a join words w on w.find @@ a.q where w.doc = $1 and numnode(a.q) > 0),
        rare as (select n, ln(1 + (select count(*) from words where doc = $1)::float8 / count(*)) as much from hits group by n)
      select section from hits join rare using (n) group by section order by sum(fits * much) desc, section limit $3`, [doc, words, most]);
    return (rows as { section: string }[]).map((r) => r.section);
  }
  async copyTo(): Promise<void> {
    throw new Error('This database is on a server, which makes its own copies.');
  }
  close(): Promise<void> {
    return this.lines.end();
  }
}

/** Connects to a Postgres server, as soon as somebody asks for something. address: like postgresql://name:password@host/database?sslmode=require */
export function connect(address: string, tables: string): ServerDb {
  let pool: Promise<Pool> | undefined;
  const open = (): Promise<Pool> => (pool ??= import('pg').then(({ default: pg }) => {
    // Big numbers come as text otherwise. Ours are times and counts, far below the limit.
    const parse = ((id: number, format?: 'text') => (id === 20 || id === 1700 ? Number : pg.types.getTypeParser(id, format))) as typeof pg.types.getTypeParser;
    const made = new pg.Pool({ connectionString: address, max: Number(process.env.DATABASE_LINES || 10), connectionTimeoutMillis: 10_000, idleTimeoutMillis: 30_000, statement_timeout: 30_000, types: { getTypeParser: parse } });
    // A line that breaks while nobody uses it is replaced by a new one. Without this the whole program would stop.
    made.on('error', (e) => console.error('[engine] database', e.message));
    return made;
  }));
  return new ServerDb({
    query: async (sql, values) => (await open()).query(sql, values),
    alone: async (work) => {
      const line = await (await open()).connect();
      try {
        return await work({ query: (sql, values) => line.query(sql, values) });
      } finally {
        line.release();
      }
    },
    end: async () => (await pool)?.end(),
  }, tables);
}
