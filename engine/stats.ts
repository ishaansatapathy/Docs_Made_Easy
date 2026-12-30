// What the shared lessons save: how often something is opened, and how often it had to be written for that.
import type { Store } from './store';

const share = (part: number, all: number): string => (all ? `${Math.round((part / all) * 100)}%` : '0%');
const big = (n: number): string => Math.round(n).toLocaleString('en');

/** days: only the last so many days. */
export async function stats(store: Store, days = 30): Promise<string> {
  const since = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  const sum = async (what: string): Promise<number> => (await store.counts(what, since)).reduce((n, c) => n + c.n, 0);
  const [opened, written, tokens, asked, answers, more, credits] = await Promise.all(['lesson opened', 'lesson written', 'lesson tokens', 'answer asked', 'answer written', 'answer tokens', 'voice credits'].map(sum)) as [number, number, number, number, number, number, number];
  const errors = await store.counts('error', since);
  const saved = (all: number, made: number, cost: number): number => (made ? Math.max(0, all - made) * (cost / made) : 0);
  const top = await Promise.all((await store.counts('lesson opened', since)).slice(0, 10).map(async ({ name, n }) => {
    const [id = '', ...how] = name.split(' ');
    const lesson = await store.lesson(id);
    return `  ${String(n).padStart(5)}  ${lesson ? `${(await store.doc(lesson.doc))?.title}: ${lesson.title}` : id} (${how.join(', ')})`;
  }));
  return [
    `The last ${days} days`,
    `Lessons: opened ${big(opened)} times, written ${big(written)} times. ${share(Math.max(0, opened - written), opened)} were there already.`,
    `Questions: asked ${big(asked)} times, written ${big(answers)} times. ${share(Math.max(0, asked - answers), asked)} were there already.`,
    `AI tokens: ${big(tokens + more)} used, about ${big(saved(opened, written, tokens) + saved(asked, answers, more))} saved.`,
    `Voice credits: ${big(credits)} used.`,
    `Errors on our side: ${big(errors.reduce((n, c) => n + c.n, 0))}${errors.length ? `, most at ${errors[0]!.name}` : ''}.`,
    ...(top.length ? ['Opened most, so worth a better AI and a voice first:', ...top] : []),
  ].join('\n');
}
