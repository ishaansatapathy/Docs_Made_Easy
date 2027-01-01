import type { NextRequest } from 'next/server';
import { z } from 'zod';
import type { Done } from '@/engine/accounts';
import { shelfOf } from '@/engine/course';
import { browserOf, fail, isFile, personOf, reply, Wish } from '@/engine/http';
import { store } from '@/engine/store';

const Id = z.string().min(1).max(60);
const Notes = z.object({
  /** These notes are from the time before this browser knew the account. */
  before: z.boolean().optional(),
  docs: z.array(z.object({
    doc: Id, lesson: Id.optional(), ...Wish.partial().shape, mark: z.object({ way: z.enum(['all', 'parts']), lesson: Id, step: z.number().int().min(0).max(99) }).optional(), seen: z.array(Id).max(2000).optional(),
  })).max(100).default([]),
  /** Which docs a question belongs to, we know from its lesson. */
  asked: z.array(Wish.extend({ id: Id, lesson: Id, question: z.string().min(1).max(400) })).max(200).default([]),
});
const first = (): Response => fail(401, 'Sign in first.', 'login');
const fresh = { headers: { 'cache-control': 'private, no-store' } };

/** The docs that this person has opened. doc: where they are in this one. */
export function GET(req: NextRequest): Promise<Response> {
  return reply(req, async () => {
    const who = await personOf(req);
    if (!who) return first();
    const doc = req.nextUrl.searchParams.get('doc');
    if (doc) return Response.json((await store().people.place(who, doc)) ?? { marks: [], seen: [], asked: [] }, fresh);
    return Response.json(await shelfOf(store(), who), fresh);
  });
}
/** Writes down what they did. */
export function POST(req: NextRequest): Promise<Response> {
  return reply(req, async () => {
    const who = await personOf(req);
    if (!who) return first();
    const { before, docs, asked } = Notes.parse(await req.json());
    const all: Done[] = [...docs as Done[]];
    for (const q of asked) {
      const doc = (await store().lesson(q.lesson))?.doc;
      if (doc) all.push({ doc, asked: [q] });
    }
    const browser = browserOf(req);
    if (before && browser) await store().people.bring(browser, who);
    const may = await Promise.all(all.map(async (d) => {
      const doc = await store().doc(d.doc);
      return !!doc && (!isFile(doc) || (await store().people.owns(doc.id, who)));
    }));
    await store().people.note(who, all.filter((_, i) => may[i]), before);
    return Response.json({});
  });
}
/** Takes docs out of the history. A file that nobody else has is deleted. */
export function DELETE(req: NextRequest): Promise<Response> {
  return reply(req, async () => {
    const who = await personOf(req);
    if (!who) return first();
    const doc = Id.parse(req.nextUrl.searchParams.get('doc'));
    const alone = await store().people.alone(who, doc);
    await store().people.forget(who, doc);
    if (alone.length) await store().deleteDoc(doc);
    return Response.json({});
  });
}
