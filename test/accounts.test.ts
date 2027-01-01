// People who sign in, and what belongs to them. Everything is tried in both databases: the file, and Postgres.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import type { Login } from '../engine/accounts';
import type { LessonRow, Store, TalkRow } from '../engine/store';
import { open, postgres, type Kind } from './open';

process.env.ENGINE_DATA = mkdtempSync(join(tmpdir(), 'accounts-'));
const folder = process.env.ENGINE_DATA;
const { ownName, serverOn } = await import('../engine/store');

const google = (sub: string, email = `${sub}@gmail.com`, more: Partial<Login> = {}): Login => ({ company: 'google', sub, name: `Name ${sub}`, email, proven: true, ...more });
const lessons = (doc: string): LessonRow[] => [0, 1, 2].map((i) => ({ id: `${doc}lesson0000000${i}`.slice(-16), doc, chapter: 1, nr: i, title: `Lesson ${i}`, page: 'https://example.com/docs', kind: 'idea', words: 100, hash: `h${i}`, refs: [], part: 1, parts: 1 }));
const doc = async (s: Store, id: string, url = `https://example.com/${id}`): Promise<LessonRow[]> => {
  await s.saveDoc({ id, url, title: `Docs ${id}`, from: 'menu', state: 'ready', total: 1, done: 1, checked: 1 });
  const list = lessons(id);
  await s.saveSections(id, url, [{ path: ['Water', 'Boiling'], blocks: [{ kind: 'text', text: `The kettle of ${id} boils water.` }] as never }]);
  await s.savePages(id, [{ url, nr: 0, depth: 0, title: 'Water', state: 'ready', words: 6, gaps: [] }]);
  await s.saveMap(id, [{ nr: 1, title: 'Guide' }], list);
  await s.index(id);
  return list;
};
const talk = (lesson: string, talk: unknown = { talk: 1 }): TalkRow => ({ lesson, lang: 'en', style: 'story', hash: 'h0', state: 'ready', model: 'm', made: Date.now(), talk });

for (const kind of ['file', 'server'] as Kind[]) {
  const store = await open(join(folder, `${kind}.db`), kind);
  after(() => store.close());
  const { people } = store;
  const it = (name: string, work: () => Promise<void>): void => void test(`${kind}: ${name}`, work);

  it('the same login is the same person, and another number is another one', async () => {
    const a = await people.enter(google('anna'));
    assert.deepEqual(await people.enter(google('anna', 'new@gmail.com')), a, 'an address can change, the number does not');
    assert.notEqual((await people.enter(google('bert'))).id, a.id);
    assert.deepEqual({ name: a.name, email: a.email }, { name: 'Name anna', email: 'anna@gmail.com' });
  });
  it('two companies lead to one account, but only if the address is proven', async () => {
    const one = await people.enter(google('cora'));
    assert.equal((await people.enter({ company: 'other', sub: 'c1', email: 'Cora@Gmail.com', proven: true })).id, one.id);
    const thief = await people.enter({ company: 'other', sub: 'c2', email: 'cora@gmail.com', proven: false });
    assert.notEqual(thief.id, one.id);
    assert.equal(await people.proven(thief.id), undefined);
    const later = await people.enter(google('cora2', 'cora@gmail.com'));
    assert.notEqual(later.id, one.id, 'an address that was given to somebody else does not open the old account');
  });
  it('two windows at the same moment make one person', async () => {
    const all = await Promise.all([1, 2, 3, 4].map(() => people.enter(google('fred'))));
    assert.equal(new Set(all.map((p) => p.id)).size, 1);
  });
  it('a visit ends when somebody leaves, or after its time, and the database does not hold its secret', async () => {
    const { id } = await people.enter(google('gina'));
    const [one, two] = [await people.visit(id), await people.visit(id)];
    assert.equal(await people.visitor(one), id);
    await people.leave(one);
    assert.equal(await people.visitor(one), undefined);
    assert.equal(await people.visitor(two), id);
    assert.equal(await people.visitor(two, Date.now() + 61 * 864e5), undefined);
    assert.equal(await people.visitor('made up'), undefined);
  });
  it('docs can wait for somebody who has never signed in', async () => {
    await doc(store, 'aaaa000000000001');
    const room = await people.expect(' Hana@Gmail.com');
    await people.note(room.id, [{ doc: 'aaaa000000000001' }], true);
    assert.equal((await people.expect('hana@gmail.com')).id, room.id);
    const hana = await people.enter(google('hana'));
    assert.deepEqual([hana.id, hana.name], [room.id, 'Name hana']);
    assert.deepEqual((await people.history(hana.id)).map((h) => [h.title, h.lessons, h.seen]), [['Docs aaaa000000000001', 3, 0]]);
  });
  it('the history knows what was seen and asked, and old notes never cover new ones', async () => {
    const [l0, l1] = await doc(store, 'aaaa000000000002') as [LessonRow, LessonRow, LessonRow];
    const { id } = await people.enter(google('ida'));
    const question = { id: 'doubt-1', lesson: l0.id, question: 'Why?', style: 'story', lang: 'en' };
    await people.note(id, [{ doc: l0.doc, lesson: l1.id, style: 'story', lang: 'hi', seen: [l0.id, l0.id] }, { doc: l0.doc, asked: [question, question] }], false, 1000);
    await people.note(id, [{ doc: l0.doc, lesson: l0.id, seen: [l0.id, l1.id] }], true, 2000);
    assert.deepEqual(await people.place(id, l0.doc), { lesson: l1.id, style: 'story', lang: 'hi', marks: [], seen: [l0.id, l1.id], asked: [question] });
    assert.deepEqual((await people.history(id)).map((h) => [h.seen, h.opened]), [[2, 1000]]);
    const many = Array.from({ length: 350 }, (_, i) => `x${i}`);
    await people.note(id, [{ doc: l0.doc, seen: many }]);
    assert.equal((await people.place(id, l0.doc))!.seen.length, 352);
    assert.equal((await people.history(id))[0]!.seen, 2, 'lessons that no longer exist do not count');
    await people.forget(id, l0.doc);
    assert.deepEqual([await people.history(id), await people.place(id, l0.doc)], [[], undefined]);
  });
  it('each way through the docs goes on at its own step', async () => {
    const [l0, l1, l2] = await doc(store, 'aaaa000000000007') as [LessonRow, LessonRow, LessonRow];
    const { id } = await people.enter(google('nora'));
    const mark = (way: 'all' | 'parts', lesson: string, step: number, before = false, now = 1000) => people.note(id, [{ doc: l0.doc, mark: { way, lesson, step } }], before, now);
    const marks = async () => (await people.place(id, l0.doc))?.marks.map((m) => [m.way, m.lesson, m.step]);
    await mark('parts', l2.id, 3);
    await mark('all', l0.id, 1, false, 2000);
    await mark('all', l0.id, 2, false, 3000);
    assert.deepEqual(await marks(), [['all', l0.id, 2], ['parts', l2.id, 3]], 'the one that was used last comes first');
    await mark('all', l1.id, 5, true, 4000);
    assert.deepEqual((await marks())![0], ['all', l0.id, 2], 'an old note of a browser never covers the account');
    await mark('parts', l1.id, 0, false, 5000);
    assert.deepEqual(await marks(), [['parts', l1.id, 0], ['all', l0.id, 2]]);
    await people.forget(id, l0.doc);
    await people.note(id, [{ doc: l0.doc }]);
    assert.deepEqual(await marks(), [], 'whoever takes docs off the list begins at the beginning');
  });
  it('what a browser had comes along: files and lessons of its own', async () => {
    const [l0] = await doc(store, 'aaaa000000000003', 'kettle.md') as [LessonRow];
    const { id } = await people.enter(google('jan'));
    await people.own(l0.doc, 'browser-1234567890');
    await store.saveTalk(talk(ownName(l0.id, 'browser-1234567890')));
    await people.bring('browser-1234567890', id);
    assert.deepEqual([await people.owns(l0.doc, id), await people.owns(l0.doc, 'browser-1234567890')], [true, false]);
    assert.equal((await store.written(l0.doc, id)).length, 1);
    assert.equal((await store.written(l0.doc, 'browser-1234567890')).length, 0);
    const other = await people.enter(google('karl'));
    await people.bring(id, other.id);
    assert.equal(await people.owns(l0.doc, id), true, 'nobody can take the things of a person');
  });
  it('a deleted account leaves nothing, and a file stays as long as somebody else has it', async () => {
    const [own] = await doc(store, 'aaaa000000000004', 'mine.md') as [LessonRow];
    const [shared] = await doc(store, 'aaaa000000000005', 'ours.md') as [LessonRow];
    const [web] = await doc(store, 'aaaa000000000006') as [LessonRow];
    const [a, b] = [await people.enter(google('lea')), await people.enter(google('mia'))];
    for (const d of [own.doc, shared.doc]) await people.own(d, a.id);
    await people.own(shared.doc, b.id);
    await people.note(a.id, [{ doc: web.doc, seen: [web.id] }, { doc: own.doc }]);
    for (const t of [talk(own.id), talk(ownName(own.id, a.id)), talk(ownName(web.id, a.id)), talk(web.id), talk('doubt-own', { doc: own.doc }), talk('doubt-web', { doc: web.doc })]) await store.saveTalk(t);
    const secret = await people.visit(a.id);
    const alone = await people.remove(a.id);
    assert.deepEqual(alone, [own.doc]);
    for (const d of alone) await store.deleteDoc(d);
    assert.deepEqual([await people.person(a.id), await people.visitor(secret), await people.history(a.id)], [undefined, undefined, []]);
    assert.deepEqual([await store.doc(own.doc), await store.sections(own.doc), await store.search(own.doc, 'kettle')], [undefined, [], []]);
    const left = await Promise.all([own.id, ownName(own.id, a.id), ownName(web.id, a.id), 'doubt-own', web.id, 'doubt-web'].map(async (l) => !!(await store.talk(l, 'en', 'story'))));
    assert.deepEqual(left, [false, false, false, false, true, true]);
    assert.equal(await people.owns(shared.doc, b.id), true);
    assert.equal((await store.search(shared.doc, 'does the kettle boil?')).length, 1);
    assert.notEqual((await people.enter(google('lea'))).id, a.id);
  });
}

after(() => rmSync(folder, { recursive: true, force: true }));
test('everything moves from the file to the server, twice without harm', async () => {
  const from = await open(join(folder, 'from.db'), 'file');
  const [l0] = await doc(from, 'aaaa000000000009') as [LessonRow];
  await from.saveTalk(talk(l0.id, { say: 'नमस्ते, "quotes" and \\ slashes' }));
  await from.count('lesson opened', 3, 'x');
  const { id } = await from.people.enter(google('nora'));
  await from.people.note(id, [{ doc: l0.doc, seen: [l0.id] }]);
  const lines = await postgres();
  const db = serverOn(lines);
  const moved = await from.moveTo(db);
  await from.moveTo(db);
  const { Store: S } = await import('../engine/store');
  const to = new S(db);
  assert.equal(moved.lessons, 3);
  for (const ask of [(s: Store) => s.docs(), (s: Store) => s.pages(l0.doc), (s: Store) => s.sections(l0.doc), (s: Store) => s.chapters(l0.doc), (s: Store) => s.lessons(l0.doc), (s: Store) => s.talk(l0.id, 'en', 'story'), (s: Store) => s.counts('lesson opened'), (s: Store) => s.search(l0.doc, 'kettle water'), (s: Store) => s.people.history(id), (s: Store) => s.people.person(id)]) assert.deepEqual(await ask(to), await ask(from));
  await Promise.all([from.close(), to.close()]);
});
