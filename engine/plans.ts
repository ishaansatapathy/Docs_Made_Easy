// How many docs somebody may have lessons made for. One is free, more are bought, and what is bought never ends.
// These docs take a place with the first new lesson or answer. Watching what is written already needs no place.
import { FREE, PLANS, type PlanId, type Room } from '../lib/plans';
import { put, type Db } from './db';

/** test: bought with play money, which counts only as long as we play. link: the page where it is paid. A plan "gift" was given by us and counts always. */
export const PLACES = `
create table if not exists places (who text not null, doc text not null, made bigint not null, primary key (who, doc)) without rowid;
create table if not exists payments (id text primary key, who text not null, plan text not null, size bigint not null, paise bigint not null, state text not null, test bigint not null, link text, payment text, made bigint not null, paid bigint) without rowid;
create index if not exists payments_who on payments (who);
create index if not exists payments_payment on payments (payment);
`;

export interface Payment { id: string; plan: PlanId; size: number; paise: number; test: boolean; link: string; made: number }
/** Why nothing new is written: nobody has signed in, all places are taken, or the payment company does not answer. */
export class PlanError extends Error {
  readonly kind: 'login' | 'plan' | 'pay';
  constructor(message: string, kind: PlanError['kind']) {
    super(message);
    this.kind = kind;
  }
}
/** After so long nobody can pay on an open page any more, and we stop asking about it. */
export const OPEN = 2 * 864e5;

const BOUGHT = "(select coalesce(sum(size), 0) from payments where who = ?1 and state = 'paid' and (test = ?2 or plan = 'gift'))";

export class Plans {
  private db: Db;
  constructor(db: Db) {
    this.db = db;
  }
  async room(who: string, test: boolean, now = Date.now()): Promise<Room> {
    const [r] = await this.db.all<{ used: number; bought: number; open: number }>(`select (select count(*) from places where who = ?1) as used, ${BOUGHT} as bought, (select count(*) from payments where who = ?1 and state = 'open' and test = ?2 and made > ?3) as open`, who, Number(test), now - OPEN);
    return { used: Number(r!.used), total: FREE + Number(r!.bought), open: Number(r!.open) > 0 };
  }
  private async has(who: string, doc: string): Promise<boolean> {
    return (await this.db.all('select doc from places where who = ? and doc = ?', who, doc)).length > 0;
  }
  /** Stands before the work. Throws if these docs have no place and none is left. */
  async check(who: string, doc: string, test: boolean): Promise<void> {
    if (await this.has(who, doc)) return;
    const { used, total } = await this.room(who, test);
    if (used >= total) throw new PlanError(`${total === FREE ? 'Your free docs are' : `Your ${total} docs are all`} in use. For lessons from these docs you need more.`, 'plan');
  }
  /** Stands after the work, so what did not work costs nothing. Two at the same moment never get the same last place: the second one waits until the first is through. */
  async take(who: string, doc: string, test: boolean, now = Date.now()): Promise<boolean> {
    await this.db.whole([
      { sql: 'update people set made = made where id = ?', values: [who] },
      { sql: `insert into places (who, doc, made) select ?1, ?3, cast(?4 as bigint) where (select count(*) from places where who = ?1) < ${FREE} + ${BOUGHT} on conflict (who, doc) do nothing`, values: [who, Number(test), doc, now] },
    ]);
    return this.has(who, doc);
  }

  async begin(who: string, plan: PlanId, { id, link, test }: { id: string; link: string; test: boolean }, now = Date.now()): Promise<void> {
    const { docs, rupees } = PLANS[plan];
    await this.db.whole(put('payments', ['id', 'who', 'plan', 'size', 'paise', 'state', 'test', 'link', 'made'], [[id, who, plan, docs, rupees * 100, 'open', Number(test), link, now]]));
  }
  /** Payments that have begun. who: only of this person. id: only this one, however old. */
  async open(of: { who: string } | { id: string }, test: boolean, now = Date.now()): Promise<Payment[]> {
    const rows = 'id' in of
      ? await this.db.all<Payment>("select id, plan, size, paise, link, made from payments where id = ? and state = 'open' and test = ?", of.id, Number(test))
      : await this.db.all<Payment>("select id, plan, size, paise, link, made from payments where who = ? and state = 'open' and test = ? and made > ? order by made desc limit 5", of.who, Number(test), now - OPEN);
    return rows.map((r) => ({ ...r, size: Number(r.size), paise: Number(r.paise), made: Number(r.made), test }));
  }
  /** How a payment of this person stands: open, paid, over or refunded. */
  async state(who: string, id: string): Promise<string | undefined> {
    return (await this.db.all<{ state: string }>('select state from payments where who = ? and id = ?', who, id))[0]?.state;
  }
  /** The money is there. Said twice, it counts once. */
  async paid(id: string, payment: string, now = Date.now()): Promise<boolean> {
    return (await this.db.run("update payments set state = 'paid', payment = ?, paid = ? where id = ? and state = 'open'", payment, now, id)) > 0;
  }
  /** Nobody can pay on this page any more. */
  async over(id: string): Promise<void> {
    await this.db.run("update payments set state = 'over' where id = ? and state = 'open'", id);
  }
  /** The whole money went back. */
  async refunded(payment: string): Promise<boolean> {
    return (await this.db.run("update payments set state = 'refunded' where payment = ? and state = 'paid'", payment)) > 0;
  }
  /** Docs that we give to somebody, like a team that has paid in another way. Only for us, from the command line. */
  async give(who: string, size: number, id: string, now = Date.now()): Promise<void> {
    await this.db.whole(put('payments', ['id', 'who', 'plan', 'size', 'paise', 'state', 'test', 'made', 'paid'], [[id, who, 'gift', size, 0, 'paid', 0, now, now]]));
  }
}
