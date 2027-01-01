// What Claude, ChatGPT, Codex or another app of somebody can do here: open docs, get the material of a lesson, and hand in the lesson that it has written.
// So the person's own plan pays for the writing, and we need no key. We read, cut, check and draw, as always.
import { createMcpHandler, InMemoryServerEventBus, McpServer, type McpHttpHandler, type ServerEventBus } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { STYLE_IDS, type Lang, type Style } from '../lib/class/types';
import { AiError } from './ai';
import { courseOf } from './course';
import { answerIn, material } from './doubt';
import { docOf, LOCAL } from './http';
import { begin } from './ingest';
import { start } from './jobs';
import { take, TooMuch, type Work } from './limits';
import { Ear, LOOK } from './news';
import { Refused } from './net';
import { selling, testing } from './pay';
import { PlanError } from './plans';
import { rules, task } from './prompt';
import { store, type DocRow, type LessonRow } from './store';
import type { WishRow } from './wishes';
import { scriptOf, speak } from './voice';
import { handIn, piecesOf, placeOf, retellIn, toRetellIn, twinOf, written } from './write';

const ABOUT = `Docs Made Easy turns the docs of any technology into short lessons. A voice explains, and a board draws itself.
You write the lessons. Docs Made Easy reads the docs, gives you the material, checks what you hand in and draws the board.
1. open_docs with the link. It gives you the chapters.
2. writing_rules, once in a chat for each style and language.
3. get_lesson gives you the material of the next lesson. Write it, and hand it in with save_lesson.
4. If save_lesson names points to correct, correct them with correct_lesson.
A lesson that is there in the other language already keeps its board. Then the material says so, and you only hand in its new words, with save_words.
5. Give the person the link to the finished lesson. They watch it there, so do not write the lesson into the chat.
If the person asks you to write their lessons without naming docs, like "Write my lessons", they choose on the website. Then call wait_for_lesson. It gives you what they have just opened there. Write it, hand it in, and call wait_for_lesson again, until it tells you to stop. In between say nothing, or only a few words.
wait_for_lesson may stay open for hours, because it waits for the person and not for us. That is right so. If your app moves it to the background, end your turn without a word: you hear by yourself when there is something to write. Never open it twice. If the line breaks, open it once more.
Else make as many lessons as the person has asked for. If they did not say how many, make one, show the link and ask.
If they did not choose, take the style "story" and the language "en".`;

/** So long somebody waits for new docs in one go, in milliseconds. */
const WAIT = 25_000;
/** How an app waits for the next wish. one: so long in one go, in milliseconds. all: after so long without a wish it stops, because every new go costs the person a little. */
interface Patience { one: number; all: number }
const HOUR = 3600_000;
const patience = (app: string): Patience => (app === HOLDS ? { one: 2 * HOUR, all: 12 * HOUR } : { one: Number(process.env.ENGINE_LISTEN ?? 45_000), all: HOUR / 6 });
/** Claude Code puts a long call into the background and wakes up when it ends. So one open line is enough, and waiting costs nothing. Codex gives up after a minute, of all others we do not know it. */
const HOLDS = 'Claude Code';
/** A line without a sign of life is cut by the app after five minutes, and by some servers in between after one. */
const ALIVE = Number(process.env.ENGINE_ALIVE ?? 25_000);
/** With so few lessons all of them are shown at once. */
const FEW = 40;

const how = {
  style: z.enum(STYLE_IDS).default('story').describe('story: begins with a picture from daily life. problem: begins with the simplest solution and shows where it breaks. soft: calm and plain, one thought after the other.'),
  lang: z.enum(['en', 'hi']).default('en').describe('en: English. hi: Hinglish, Hindi in Latin letters with the technical words in English.'),
};
const step = z.object({
  name: z.string().max(80).describe('1 to 3 words'),
  story: z.boolean().default(false).describe('True if this step is an example from daily life'),
  fresh: z.boolean().default(false).describe('True wipes the board first'),
  uses: z.array(z.string().max(12)).max(60).default([]).describe('The numbers of the pieces that this step teaches, like "b3"'),
  say: z.string().max(3000).describe('What the voice says'),
  draw: z.array(z.string().max(300)).max(40).describe('What appears on the board, line by line, as writing_rules explains'),
});
const skipped = z.array(z.object({ block: z.string().max(12), why: z.string().max(300) })).max(80).default([]).describe('Pieces that have nothing to teach, each with the reason');
const lesson = z.string().max(60).describe('The id of the lesson, from get_lesson, wait_for_lesson or open_docs');

/** What an app gets to write. */
const sheet = (id: string, style: Style, lang: Lang, work: string): string => `lesson: ${id}, style: ${style}, lang: ${lang}
Write it by the writing_rules of this style and language, and hand it in with save_lesson.

${work}`;

/** The same for a lesson that is there in the other language. */
const wordsOnly = (id: string, style: Style, lang: Lang, work: string): string => `lesson: ${id}, style: ${style}, lang: ${lang}
This lesson is there in the other language already, and its board stays. You only write its words, and hand them in with save_words. You do not need writing_rules for it.

${work}`;

type Answer = { content: { type: 'text'; text: string }[]; isError?: boolean };
const say = (text: string, isError = false): Answer => ({ content: [{ type: 'text', text }], ...(isError ? { isError } : {}) });
/** Every error becomes words that the app can pass on. */
async function words(work: () => Promise<string>): Promise<Answer> {
  try {
    return say(await work());
  } catch (e) {
    if (e instanceof Refused || e instanceof TooMuch || e instanceof AiError) return say(e.message, true);
    if (e instanceof z.ZodError) return say(`This is not a whole lesson yet. ${e.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`, true);
    console.error('[engine] connector', e);
    await store().count('error', 1, 'connector').catch(() => undefined);
    return say('Something went wrong on the side of Docs Made Easy. Try again in a minute.', true);
  }
}
const limit = (who: string, work: Work): void => {
  if (!LOCAL) take(who, work);
};

type Course = Awaited<ReturnType<typeof courseOf>>;
type Way = `${Style}-${Lang}`;
/** The first lesson that nobody has written yet. What stands beside the way of learning comes last. */
function nextOf(course: Course, way: Way, chapter?: number): Course['chapters'][number]['lessons'][number] | undefined {
  const open = course.chapters.filter((c) => chapter === undefined || c.nr === chapter).flatMap((c) => c.lessons).filter((l) => !l.ready.includes(way));
  return open.find((l) => l.kind !== 'aside') ?? open[0];
}
function show(doc: DocRow, course: Course, page: string, chapter?: number): string {
  const all = course.chapters.flatMap((c) => c.lessons);
  const some = chapter === undefined ? course.chapters : course.chapters.filter((c) => c.nr === chapter);
  if (!some.length) return `These docs have no chapter ${chapter}. Its chapters: ${course.chapters.map((c) => c.nr).join(', ')}.`;
  const long = chapter !== undefined || all.length <= FEW;
  return `${doc.title}. docs: ${doc.id}
${doc.total} pages, ${all.length} lessons in ${course.chapters.length} chapters. The person sees them here: ${page}
${long ? 'Behind a lesson stands in which style and language it is written already.' : 'For the lessons of one chapter, call open_docs with its number.'}

${some.map((c) => `Chapter ${c.nr}: ${c.within ? `${c.within}, ` : ''}${c.title} (${c.lessons.length} lessons)${long ? c.lessons.map((l) => `\n- ${l.id} ${l.title}${l.ready.length ? ` [${l.ready.join(', ')}]` : ''}`).join('') : ''}`).join('\n')}`;
}

/** The tools for one person. later: keeps this server awake until a work is done. */
function serve(who: string, app: string, site: string, later: (work: Promise<unknown>) => void): McpServer {
  const server = new McpServer({ name: 'docs-made-easy', title: 'Docs Made Easy', version: '1.0.0', websiteUrl: site }, { instructions: ABOUT });
  const pageOf = (doc: string, id?: string, way?: Way): string => `${site}/learn/${doc}${id ? `?${new URLSearchParams({ lesson: id, ...(way ? { style: way.split('-')[0]!, lang: way.split('-')[1]! } : {}) }).toString()}` : ''}`;
  const mayOpen = async (id: string): Promise<DocRow> => {
    const doc = await docOf(who, id);
    if (!doc) throw new Refused('Docs Made Easy does not have these docs. Open them with open_docs first.');
    if (doc.state !== 'ready') throw new Refused(doc.state === 'reading' ? 'These docs are still being read. Try again in a minute.' : doc.note ?? 'These docs could not be read.');
    return doc;
  };
  const { plans, wishes } = store().people;
  /** The person has a place for these docs, or a free one. */
  const place = async (doc: string): Promise<void> => {
    if (selling()) await plans.check(who, doc, testing()).catch((e: unknown) => {
      throw e instanceof PlanError ? new Refused(`${e.message} The person can get them here: ${site}/pricing`) : e;
    });
  };
  const lessonFor = async (id: string) => {
    const row = await store().lesson(id);
    if (!row) throw new Refused('There is no lesson with this id. The docs may have changed. Call get_lesson again.');
    await mayOpen(row.doc);
    return row;
  };

  server.registerTool('open_docs', {
    title: 'Open docs',
    description: 'Opens the docs behind a link and lists their chapters. New docs are read first, which can take some minutes for a big website. Use this first when the person names docs or gives a link. If they do not, use wait_for_lesson.',
    inputSchema: z.object({
      link: z.string().min(3).max(2000).describe('The address of the docs, like https://expressjs.com, or the id of docs that are open already'),
      chapter: z.number().int().optional().describe('The number of a chapter, to see its lessons'),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  }, ({ link, chapter }) => words(async () => {
    const ours = link.startsWith(`${site}/learn/`) ? new URL(link).pathname.split('/')[2]! : link.trim();
    let id = ours;
    if (!/^[0-9a-f]{16}$/.test(ours) || !(await docOf(who, ours))) {
      const found = await begin(store(), { link }, () => limit(who, 'docs'));
      id = found.id;
      if (found.go) later(start(`docs ${id}`, found.go).catch((e: unknown) => console.error('[engine] docs', id, e)));
    }
    const end = Date.now() + WAIT;
    let doc = await docOf(who, id);
    while (doc?.state === 'reading' && Date.now() < end) {
      await new Promise((ok) => setTimeout(ok, 800));
      doc = await docOf(who, id);
    }
    if (!doc) throw new Refused('Docs Made Easy does not have these docs.');
    if (doc.state === 'reading') return `${doc.title || 'The docs'}: still reading, ${doc.done} of ${doc.total || 'many'} pages are done. Call open_docs again with the same link.`;
    if (doc.state === 'failed') throw new Refused(doc.note ?? 'These docs could not be read.');
    await store().people.note(who, [{ doc: id }]);
    return show(doc, await courseOf(store(), doc, who), pageOf(id), chapter);
  }));

  server.registerTool('writing_rules', {
    title: 'Get the writing rules',
    description: 'Explains how a lesson has to sound and how the board is drawn. Read it once in a chat for each style and language, before you write the first lesson.',
    inputSchema: z.object(how),
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, ({ style, lang }) => words(async () => `${await rules(style, lang)}

Here you do not answer with JSON in the chat. Hand the lesson in with the tool save_lesson, which has the same fields.`));

  /** What there is to do for a lesson: all of it, or only its words. */
  const lessonWork = async (row: LessonRow, style: Style, lang: Lang): Promise<string> => {
    const twin = await twinOf(store(), row, style, lang, who);
    if (twin) return wordsOnly(row.id, style, lang, await toRetellIn(store(), row, style, lang, twin.talk));
    const [pieces, where] = await Promise.all([piecesOf(store(), row), placeOf(store(), row)]);
    return sheet(row.id, style, lang, task(where, pieces));
  };
  server.registerTool('get_lesson', {
    title: 'Get the material of a lesson',
    description: 'Gives you the piece of the docs that one lesson teaches, and what the lesson has to do. Without a lesson id you get the next one that is not written yet.',
    inputSchema: z.object({ docs: z.string().max(40).describe('The id of the docs, from open_docs'), lesson: lesson.optional(), chapter: z.number().int().optional().describe('Take the next lesson of this chapter'), ...how }),
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, ({ docs, lesson: wanted, chapter, style, lang }) => words(async () => {
    const doc = await mayOpen(docs);
    const way: Way = `${style}-${lang}`;
    const id = wanted ?? nextOf(await courseOf(store(), doc, who), way, chapter)?.id;
    if (!id) return `Every lesson here is written already: ${pageOf(docs)}`;
    const row = await lessonFor(id);
    const all = await store().talk(id, lang, style);
    if (all?.state === 'ready' && all.hash === row.hash) return `Everybody has this lesson already, there is nothing to write. The person can watch it here: ${pageOf(row.doc, id, way)}`;
    await place(row.doc);
    return lessonWork(row, style, lang);
  }));

  /** What to write for a wish. Nothing, if it is there already or cannot be written any more. */
  const workOf = async (w: WishRow): Promise<string | undefined> => {
    const row = await lessonFor(w.lesson);
    await place(row.doc);
    if (w.question) {
      const mark = (await store().people.marks(who, row.doc)).find((m) => m.lesson === row.id);
      const { pieces, place: where } = await material(store(), { question: w.question, lesson: row, style: w.style, lang: w.lang, reader: who, ...(mark ? { at: mark.step } : {}) });
      return `The person has a question.\n${sheet(w.id, w.style, w.lang, task(where, pieces))}`;
    }
    const there = await written(store(), row, w.style, w.lang, who);
    if (there?.state === 'ready' && there.hash === row.hash) return undefined;
    return lessonWork(row, w.style, w.lang);
  };
  server.registerTool('wait_for_lesson', {
    title: 'Wait for the next lesson',
    description: 'Call this first when the person writes "Write my lessons" or "Write my lessons with Docs Made Easy" and names no docs. Do not ask them which docs: they choose on the website. Gives you what they have just opened or asked there: the material of a lesson, or of an answer to their question. If there is nothing yet, it waits. In some apps that takes hours and goes on in the background: then end your turn, you hear when there is something. Write what you get, hand it in with the tool that it names, and call this again, until it tells you to stop.',
    inputSchema: z.object({}),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, (_, ctx) => words(async () => {
    const { one, all } = patience(app);
    const { signal, _meta } = ctx.mcpReq;
    const end = Date.now() + one;
    const ear = new Ear([`who ${who}`]);
    let [alive, signs] = [0, 0];
    try {
      while (!signal.aborted) {
        const w = await wishes.next(who);
        if (w) {
          const work = await workOf(w).catch(async (e: unknown) => {
            // It cannot be written, and the page says why as soon as the person tries it there.
            await wishes.done(who, w);
            throw e;
          });
          if (work) {
            await wishes.heard(who, true);
            return work;
          }
          await wishes.done(who, w);
          continue;
        }
        if (Date.now() >= end) break;
        if (Date.now() - alive >= ALIVE) {
          alive = Date.now();
          await wishes.heard(who);
          if (_meta?.progressToken !== undefined) await ctx.mcpReq.notify({ method: 'notifications/progress', params: { progressToken: _meta.progressToken, progress: ++signs, message: 'Connected. Open a lesson on the website.' } });
        }
        await ear.next(Math.min(LOOK, ALIVE, end - Date.now()), signal);
      }
    } finally {
      ear.close();
    }
    if (signal.aborted) {
      // The app was closed. The page should not wait for it.
      if (one > HOUR) await wishes.rest(who);
      return '';
    }
    if ((await wishes.heard(who)) < all) return 'Nothing new yet. Call wait_for_lesson again now, without a word to the person.';
    await wishes.rest(who);
    return 'Stop here. The person has opened nothing new for a long time. Tell them in one sentence: when they want more lessons, they only have to write "Write my lessons" again.';
  }));

  /** What the app hears after it has handed something in. how: a whole lesson, some steps of it, or its words in the other language. */
  const handed = (o: { lesson: string; style: Style; lang: Lang }, given: unknown, how: 'all' | 'fix' | 'words'): Promise<Answer> => words(async () => {
    limit(who, 'write');
    const wanted = { id: o.lesson, style: o.style, lang: o.lang };
    const wish = await wishes.get(who, wanted);
    const doubt = o.lesson.startsWith('doubt-');
    if (doubt && (!wish?.question || how === 'words')) throw new Refused('This question is not open any more.');
    const fix = how === 'fix';
    const row = await lessonFor(doubt ? wish!.lesson : o.lesson);
    const way: Way = `${o.style}-${o.lang}`;
    await place(row.doc);
    const { talk, letter } = doubt ? await answerIn(store(), { ...wanted, question: wish!.question!, lesson: row, reader: who }, given, fix) : how === 'words' ? await retellIn(store(), row, o.style, o.lang, who, given) : await handIn(store(), row, o.style, o.lang, who, given, fix);
    if (wish) await (letter ? wishes.fixing(who, wanted) : wishes.done(who, wanted));
    if (wish) await wishes.heard(who, true);
    const page = pageOf(row.doc, row.id, way);
    const more = wish ? ' Now call wait_for_lesson again.' : '';
    if (!talk) return `Everybody has this lesson already, so yours was not needed. The person can watch it here: ${page}${more}`;
    if (selling()) await plans.take(who, row.doc, testing());
    if (letter) return `It is saved, but it is not good yet. Correct it with ${how === 'words' ? 'save_words' : 'correct_lesson'}.\n\n${letter}`;
    if (more) return `"${talk.title}" is ready, and it opens on their page by itself.${more}`;
    const next = nextOf(await courseOf(store(), (await mayOpen(row.doc)), who), way);
    return `"${talk.title}" is ready. The person can watch it here: ${page}\n${next ? `The next lesson that is not written yet: ${next.id} ${next.title}` : 'Now every lesson of these docs is written.'}`;
  });
  server.registerTool('save_lesson', {
    title: 'Save a lesson',
    description: 'Hands in a whole lesson that you have written. It is checked against the docs and drawn. You get the link for the person, or the points to correct. Only this person sees it.',
    inputSchema: z.object({ lesson, ...how, title: z.string().min(1).max(120).describe('The topic in 1 to 4 words'), steps: z.array(step).min(1).max(16).describe('4 to 8 steps'), skipped, question: z.object({ ask: z.string().max(500), answer: z.string().max(800) }).optional().describe('One short question that makes the learner think') }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, ({ lesson: id, style, lang, ...talk }) => handed({ lesson: id, style, lang }, talk, 'all'));
  server.registerTool('correct_lesson', {
    title: 'Correct a lesson',
    description: 'Hands in only the steps of a lesson that you have corrected after save_lesson.',
    inputSchema: z.object({ lesson, ...how, steps: z.array(step.extend({ nr: z.number().describe('The number of the step. 3.5 is a new step after step 3. A step with an empty "say" is taken out.') })).min(1).max(16), skipped }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, ({ lesson: id, style, lang, ...fix }) => handed({ lesson: id, style, lang }, fix, 'fix'));
  server.registerTool('save_words', {
    title: 'Save the words of a lesson',
    description: 'Hands in only the words of a lesson that is there in the other language already. Its board stays as it is. Use it when the material of the lesson says so.',
    inputSchema: z.object({ lesson, ...how, steps: z.array(z.string().min(1).max(3000)).min(1).max(16).describe('What the voice says in every step, all steps in the same order, with their marks like {1}'), question: z.object({ ask: z.string().min(1).max(500), answer: z.string().min(1).max(800) }).optional().describe('The question at the end and its answer, in the new language') }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, ({ lesson: id, style, lang, ...told }) => handed({ lesson: id, style, lang }, told, 'words'));
  return server;
}

/** Lines on which an app hears that the tools have changed. After a restart it asks for them again by itself. When the dev server only loads this file again nobody would tell it, and a window that is open would keep the old tools. */
const place = globalThis as { docsTools?: ServerEventBus };
const bus = (place.docsTools ??= new InMemoryServerEventBus());

/** The door for MCP. Whoever opens it has to look at the pass first, and says in "extra" who it is and what our address is. */
export const connector = (later: (work: Promise<unknown>) => void): McpHttpHandler => {
  const door = createMcpHandler(({ authInfo }) => {
    const { who, app, site } = authInfo!.extra as { who: string; app: string; site: string };
    return serve(who, app, site, later);
  }, { bus, maxSubscriptions: 5000, maxRequestBodySize: 256 * 1024, onerror: (e) => console.error('[engine] connector', e.message) });
  door.notify.toolsChanged();
  return door;
};
