// Records the sample lessons of the page. How a lesson is recorded is in record.mjs.
// Usage: npm run voice                      all lessons but the ones in KEEP
//        npm run voice -- rust-story-en     only these
// Our own voices speak them, if the voice lab is running. Only without it they come from ElevenLabs, and then a lesson costs again if its text, voice or model changes.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { own } from './own.mjs';
import { breathsOf, cost, mix, take } from './record.mjs';

// The lessons are written for Next, without the ending in their imports. Node wants it.
registerHooks({ resolve: (name, context, next) => next(name.startsWith('.') && !/\.\w+$/.test(name) ? `${name}.ts` : name, context) });
const { LESSONS } = await import('../lib/class/index.ts');
const { aloud } = await import('../engine/aloud.ts');

const OUT = new URL('../public/lesson/', import.meta.url);
const TIMES = new URL('../lib/class/timing.json', import.meta.url);
mkdirSync(OUT, { recursive: true });
/**
 * For some lessons the best take of every step was chosen against the full recordings of the teachers.
 * takes.json: speed and seed for every step, or "whole" for a step that is taken from the recording in one go. It belongs to the texts as they are now.
 */
const TAKES = JSON.parse(readFileSync(new URL('./takes.json', import.meta.url), 'utf8'));
/** Takes of ElevenLabs that are good as they are, made with older settings. They are only recorded again when they are named. */
const KEEP = ['rust-story-en'];

const only = process.argv.slice(2);
const wanted = (id, ours) => (only.length ? only.includes(id) : ours || !KEEP.includes(id));
const lessons = Object.values(LESSONS).flatMap((d) => Object.values(d)).flatMap((l) => ['en', 'hi'].map((lang) => {
  const id = `${l.doc}-${l.style}-${lang}`;
  const steps = l.steps.map(({ say }) => (lang === 'en' ? { shown: say.en, read: say.en.replace(/\{\w+\}/g, '') } : { shown: say.hi[0], read: say.hi[1] }));
  const ours = !!own(l.style, lang);
  return { id, ours, input: { style: l.style, lang, steps: ours ? steps.map((s) => ({ ...s, read: aloud(s.read) })) : steps, takes: TAKES[id] ?? 'whole' } };
}));

const times = existsSync(TIMES) ? JSON.parse(readFileSync(TIMES, 'utf8')) : {};
// The others only lend their breaths, so they must not cost anything.
const chosen = lessons.filter(({ id, ours, input }) => wanted(id, ours) || (!ours && cost(input) === 0));
const one = async ({ id, ours, input }) => ({ id, ours, got: await take(input) });
// Ours one after the other, and one voice after the other: to change it takes the graphics card half a minute.
const takes = await Promise.all(chosen.filter((l) => !l.ours).map(one));
for (const l of chosen.filter((x) => x.ours).sort((x, y) => (own(x.input.style, x.input.lang) < own(y.input.style, y.input.lang) ? -1 : 1))) takes.push(await one(l));
/** Every voice breathes with its own breath, from all of its recordings. */
const air = {};
for (const { ours, got } of takes) if (!ours) (air[got.voice] ??= []).push(...breathsOf(got.all));
Object.entries(air).forEach(([v, b]) => console.log(`${v}: ${b.length} breaths found`));
for (const { id, got } of takes.filter((t) => wanted(t.id, t.ours))) {
  const { mp3, time } = await mix(got, air[got.voice]);
  writeFileSync(new URL(`${id}.mp3`, OUT), mp3);
  times[id] = time;
  const total = time.reduce((sum, s) => sum + s.words.length, 0);
  console.log(`${id.padEnd(18)} ${total} words, ${time.at(-1).end.toFixed(1)} s, ${Math.round((total / time.at(-1).end) * 60)} words a minute`);
}
writeFileSync(TIMES, JSON.stringify(times));
console.log(`${takes.reduce((sum, t) => sum + t.got.paid, 0)} credits paid now`);
