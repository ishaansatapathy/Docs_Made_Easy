// What a page knows about the person before it is sent, so that nothing appears later or jumps.
import { cookies, headers } from 'next/headers';
import type { Doc, Me } from '../lib/me';
import { shelfOf } from './course';
import { LOCAL, meOf } from './http';
import { isOn, WAYS, type Way } from './login';
import { store } from './store';

/** Who has signed in here. The same cookie as in http: over a safe line only the one that no other website can set. */
export async function visitorHere(): Promise<string | undefined> {
  const all = await cookies();
  const secret = (all.get('__Host-docs-visit') ?? (process.env.SITE?.startsWith('https:') ? undefined : all.get('docs-visit')))?.value;
  return secret ? store().people.visitor(secret) : undefined;
}
/** The ways to sign in. While we build, a way that has no keys yet is shown too, and says so. */
export const ways = (): Me['ways'] => (Object.keys(WAYS) as Way[]).filter((w) => isOn(w) || LOCAL).map((w) => ({ id: w, name: WAYS[w].name, on: isOn(w) }));
export async function aboutMe(id: string | undefined): Promise<Me> {
  const [person, apps, room] = id ? await meOf(id) : [];
  return { ways: ways(), ...(person ? { person: { id: person.id, name: person.name, ...(person.email ? { email: person.email } : {}) }, apps: apps!, ...(room ? { room } : {}) } : {}) };
}
/** The person and their docs. */
export async function homeHere(): Promise<{ me: Me; docs: Doc[] }> {
  const id = await visitorHere();
  const [me, docs] = await Promise.all([aboutMe(id), id ? shelfOf(store(), id) : []]);
  return { me, docs };
}
/** Our own address, for a page that shows it. */
export const siteHere = async (): Promise<string> => (process.env.SITE ? new URL(process.env.SITE).origin : `http://${(await headers()).get('host') ?? 'localhost:5180'}`);
