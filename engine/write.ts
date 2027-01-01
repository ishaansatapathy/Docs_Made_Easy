// Writes one lesson: gives the AI the piece of the docs, checks the answer, lets it correct what is wrong, and hands the rest to the board.
import type { Lang, Lesson, Style, Timing } from '../lib/class/types';
import { AiError, type Ai, type Ask, type Turn } from './ai';
import { badness, check, englishBoard, terms, unseen, type Problem, type Proof } from './check';
import { compose, LOOK, type Drawn } from './layout';
import { Refused } from './net';
import { length, lexicon, linesOf, retelling, rules, task, toRetell, type Piece, type Place } from './prompt';
import { ASKED, marked, retold, SAID, TOLD, written as onBoard } from './retell';
import { ownName, type LessonRow, type Store, type TalkRow } from './store';
import { symbols } from './symbols';
import { bare, FIX, Fix, mend, resay, SHAPE, Talk, type Op, type TalkStep, wordsOf } from './talk';
import { draft } from './timing';
import { plain, weight } from './types';

/** What is saved for a lesson, and all that the player needs. */
export interface Written {
  title: string;
  lesson: Lesson;
  time: Timing[];
  talk: Talk;
  /** For every piece of the docs the steps that teach it, from 0. Empty: left out, with the reason. */
  pieces: { id: string; steps: number[]; why?: string }[];
  /** What the checks still do not like. Shown to nobody, but kept. */
  left: Problem[];
  tries: number;
  tokens: { read: number; wrote: number };
  /** With which way to draw the board was made. */
  look?: number;
}
export interface Progress { /** The names of the steps that are written so far. */ steps: string[]; doing: 'waiting' | 'writing' | 'correcting' | /** The board is there already, only its words change to the other language. */ 'retelling' }
/** How often a lesson may be corrected. After that the best try counts. On the own computer every round takes minutes. */
const rounds = (ai: Ai): number => (ai.company === 'ollama' ? 1 : 2);

/** The blocks of a lesson with short numbers, in the order of the docs. */
export async function piecesOf(store: Store, lesson: LessonRow): Promise<Piece[]> {
  const sections = new Map((await store.sectionsById(lesson.refs.map((r) => r.section))).map((s) => [s.id, s]));
  let n = 0;
  return lesson.refs.flatMap((r) => {
    const s = sections.get(r.section);
    return (s?.blocks.slice(r.from, r.to) ?? []).map((block) => ({ id: `b${++n}`, block, path: s!.path, page: s!.page, ...(s!.anchor ? { anchor: s!.anchor } : {}) }));
  });
}
export async function placeOf(store: Store, lesson: LessonRow): Promise<Place> {
  const [doc, chapters, lessons] = await Promise.all([store.doc(lesson.doc), store.chapters(lesson.doc), store.lessons(lesson.doc)]);
  const own = lessons.filter((l) => l.chapter === lesson.chapter);
  const nr = own.findIndex((l) => l.id === lesson.id);
  const real = lessons.filter((l) => l.kind !== 'aside');
  const at = lessons.findIndex((l) => l.id === lesson.id);
  const chapter = chapters.find((c) => c.nr === lesson.chapter);
  const first = real[0]?.id === lesson.id ? 'docs' : nr === 0 ? 'chapter' : undefined;
  return {
    docs: doc?.title ?? '', chapter: chapter ? (chapter.within ? `${chapter.within}, ${chapter.title}` : chapter.title) : '', title: lesson.title, kind: lesson.kind, nr: nr + 1, of: own.length,
    ...(first ? { first } : {}), before: lessons.slice(0, at).filter((l) => l.kind !== 'aside').map((l) => l.title), ...(lessons[at + 1] ? { next: lessons[at + 1]!.title } : {}),
  };
}

/** The JSON in an answer. Small models like to put words or a frame around it. */
function json(text: string): unknown {
  const [a, b] = [text.indexOf('{'), text.lastIndexOf('}')];
  if (a < 0 || b < a) return undefined;
  try {
    return JSON.parse(text.slice(a, b + 1));
  } catch {
    return undefined;
  }
}
/** What the writer gets back for a correction: its own words. */
const own = (t: Talk): string => JSON.stringify({ title: t.title, steps: t.steps.map((s, i) => ({ nr: i + 1, name: s.name, story: !!s.story, fresh: !!s.fresh, uses: s.uses, say: s.say, draw: s.raw })), skipped: t.skipped });
const list = (p: Problem[]): string => p.map((x, i) => `${i + 1}. ${x.step ? `Step ${x.step}: ` : ''}${x.what}`).join('\n');

/** What this lesson teaches from, as one text. */
const textOf = (pieces: Piece[]): string => pieces.map((p) => `${p.path.join(' ')} ${plain(p.block)}`).join('\n');
/** Puts a written lesson on the board: every thing gets its place and its symbol, every piece of code its lines. */
function draw(talk: Talk, pieces: Piece[], docs: string, style: Style): Drawn {
  const code = new Map(pieces.map((p) => [p.id, p]));
  const { of, lang } = symbols({ page: pieces[0]?.page ?? '', docs, text: textOf(pieces) });
  return compose(talk, style, {
    pic: of, lang,
    code: (block, lines) => {
      const p = code.get(block);
      if (p?.block.kind !== 'code') return undefined;
      const all = linesOf(p.block);
      const [a = 1, b = a] = (lines?.match(/\d+/g) ?? ['1', String(all.length)]).map(Number);
      const from = Math.min(Math.max(1, a), all.length);
      const rows = all.slice(from - 1, Math.min(Math.max(b, from), from + 15)).map((r) => r.replace(/\t/g, '  ').slice(0, 86));
      while (rows.length > 1 && !rows.at(-1)!.trim()) rows.pop();
      return { rows, first: from, ...(p.block.lang ? { lang: p.block.lang } : {}) };
    },
  });
}

const ON = 'On the board: ';
const troublesOf = (d: Drawn): Problem[] => d.troubles.map((t) => ({ what: `${ON}${t}` }));
/** What a drawing changes in a saved lesson. */
const laid = ({ lesson }: Drawn, lang: Lang): Pick<Written, 'lesson' | 'time' | 'look'> => ({ lesson, time: draft(lesson, lang), look: LOOK });

/** A lesson after the check. */
interface Judged { talk: Talk; proof: Proof; bad: number }
/** Reads what a writer gives back: puts small slips right, checks the rest, and hands it to the board. */
async function editor({ pieces, place, style, lang }: { pieces: Piece[]; place: Place; style: Style; lang: Lang }) {
  const [system, words] = [await rules(style, lang), await lexicon()];
  const [example, source] = [drawnIn(system), textOf(pieces)];
  const isCode = (id: string): boolean => pieces.some((p) => p.id === id && p.block.kind === 'code');
  return {
    system,
    judge(given: Talk): Judged {
      // The first board is always a new one.
      const talk = { ...given, steps: mend(foreign(once(given.steps.filter((s) => s.say)), example, source).map((s, i) => (i ? s : { ...s, fresh: false })), isCode) };
      const proof = check(talk, pieces, place, style, lang, words);
      return { talk, proof, bad: badness(proof) };
    },
    finish({ talk: best, proof }: Judged, tries: number, tokens: Written['tokens']): Written {
      // Nobody can follow code that is only talked about. If the writer has forgotten it to the end, it stands on the board when its step begins.
      const forgotten = place.kind === 'doubt' ? [] : unseen(best, pieces, proof.taught);
      const talk = { ...best, steps: best.steps.map((s, i) => ({ ...s, draw: [...forgotten.flatMap((p) => (proof.taught[p.id]![0] === i ? [{ do: 'code' as const, at: 0, id: p.id, block: p.id }] : [])), ...s.draw] })) };
      const drawn = draw(talk, pieces, place.docs, style);
      const why = new Map(proof.skipped.map((s) => [s.block, s.why]));
      return {
        title: talk.title, ...laid(drawn, lang), talk,
        pieces: pieces.filter((p) => p.block.kind !== 'image').map((p) => ({ id: p.id, steps: proof.taught[p.id] ?? [], ...(why.has(p.id) ? { why: why.get(p.id)! } : proof.taught[p.id] ? {} : { why: weight(p.block) < 4 ? 'Nothing to learn in it.' : 'Not taught. Read it in the docs.' }) })),
        left: [...proof.problems, ...troublesOf(drawn)], tries, tokens,
      };
    },
  };
}
/** Small things alone are not worth one more round. */
const enough = ({ proof, bad }: Judged): boolean => !proof.problems.some((p) => p.hard) && bad < 4;
/** What the writer hears about the lesson. */
const letter = ({ proof }: Judged): string => `An editor has checked your lesson. Correct only these points:\n${list(proof.problems.slice(0, 14))}\n\nGive back only the steps that change, complete, each with its number "nr". A new step after step 3 gets the number 3.5. A step with an empty "say" is taken out. Keep what is good. "skipped" is the whole list as it is at the end.`;

export async function writeLesson(o: { ai: Ai; pieces: Piece[]; place: Place; style: Style; lang: Lang; onProgress?: (p: Progress) => void; signal?: AbortSignal }): Promise<Written> {
  const { ai, pieces, place } = o;
  const { system, judge, finish } = await editor(o);
  const turns: Turn[] = [{ who: 'person', text: task(place, pieces) }];
  const tokens = { read: 0, wrote: 0 };
  let best: Judged | undefined;
  let now: Talk | undefined;
  let tries = 0;
  const signal = o.signal ? { signal: o.signal } : {};
  const most = rounds(ai);
  for (let round = 0; round <= most; round++) {
    const fixing = !!now;
    const answer = await ai.ask({
      system, turns, shape: fixing ? FIX : SHAPE, steps: 8, ...signal,
      onText: (all) => o.onProgress?.({ steps: [...all.matchAll(/"name"\s*:\s*"([^"]{1,60})"/g)].map((m) => m[1]!), doing: fixing ? 'correcting' : 'writing' }),
    });
    tries++;
    tokens.read += answer.read;
    tokens.wrote += answer.wrote;
    const got = json(answer.text);
    if (fixing) {
      const fix = Fix.safeParse(got);
      if (!fix.success) break;
      now = merge(now!, fix.data);
    } else {
      const talk = Talk.safeParse(got);
      if (!talk.success) {
        // No lesson at all. Ask once more from the beginning.
        if (round < most) continue;
        break;
      }
      now = { ...talk.data, steps: shorter(talk.data, length(pieces, place.kind)[1]) };
    }
    const judged = judge(now);
    now = judged.talk;
    if (!best || judged.bad <= best.bad) best = judged;
    if (enough(judged)) break;
    turns.splice(1, turns.length, { who: 'ai', text: own(now) }, { who: 'person', text: letter(judged) });
  }
  if (!best) throw new AiError('The AI did not give back a lesson. Try again, or choose a bigger model.', 'broken');
  return finish(best, tries, tokens);
}

/** Reads a lesson that was said in the other language: what is wrong with its words, and the lesson with its old board. */
async function reteller({ twin, pieces, place, style, lang }: { twin: Written; pieces: Piece[]; place: Place; style: Style; lang: Lang }) {
  const words = await lexicon();
  const { talk: was } = twin;
  const same = (p: Problem): string => `${p.step ?? ''} ${p.what}`;
  // What the editor did not like before is no fault of the new words.
  const old = new Set(check(was, pieces, place, style, lang === 'en' ? 'hi' : 'en', words).problems.map(same));
  return {
    work: toRetell(place, lang, was.steps.map(marked), was.steps.map(onBoard), was.question),
    /** wrong: what has to be put right. Without a talk nobody could understand the answer. */
    judge(given: unknown): (Judged & { wrong: Problem[] }) | undefined {
      const got = retold(was, given);
      if (!got) return undefined;
      const proof = check(got.talk, pieces, place, style, lang, words);
      const fresh = proof.problems.filter((p) => !old.has(same(p)));
      return { talk: got.talk, proof, bad: badness({ ...proof, problems: fresh }) + 2 * got.lost.length, wrong: [...fresh.filter((p) => p.hard), ...got.lost] };
    },
    finish({ talk, proof }: Judged, tries: number, tokens: Written['tokens']): Written {
      const drawn = draw(talk, pieces, place.docs, style);
      return { title: talk.title, ...laid(drawn, lang), talk, pieces: twin.pieces, left: [...proof.problems, ...troublesOf(drawn)], tries, tokens };
    },
  };
}
const again = (wrong: Problem[]): string => `An editor has read it. Correct only these points, and give back all steps once more, with their marks:\n${list(wrong)}`;
/** Says a lesson in the other language. twin: the lesson as it is there. Its board is not drawn again, so both languages show the same. */
export async function retellLesson(o: { ai: Ai; twin: Written; pieces: Piece[]; place: Place; style: Style; lang: Lang; onProgress?: (p: Progress) => void; signal?: AbortSignal }): Promise<Written> {
  const { ai, twin } = o;
  const [{ work, judge, finish }, system] = await Promise.all([reteller(o), retelling(o.style, o.lang)]);
  const { steps, question } = twin.talk;
  const tell = (n: number): void => o.onProgress?.({ steps: steps.slice(0, n).map((s) => s.name), doing: 'retelling' });
  const tokens = { read: 0, wrote: 0 };
  const ask = async (q: Omit<Ask, 'system' | 'signal'>, answer: string): Promise<{ text: string; got: unknown }> => {
    const { text, read, wrote } = await ai.ask({ ...q, system: `${system}\n\n# The answer\nJSON only, on one line: ${answer}`, ...(o.signal ? { signal: o.signal } : {}) });
    tokens.read += read;
    tokens.wrote += wrote;
    return { text, got: json(text) };
  };
  const turns: Turn[] = [{ who: 'person', text: work }];
  /** A small model loses its way in a whole lesson. It gets one step after the other. */
  let small = ai.company === 'ollama';
  let parts: unknown[] = [];
  let best: (Judged & { wrong: Problem[] }) | undefined;
  let tries = 0;
  while (tries <= rounds(ai)) {
    tries++;
    let given: unknown;
    if (small) {
      const last = best;
      for (const [i] of steps.entries()) {
        const wrong = last?.wrong.filter((p) => p.step === i + 1) ?? [];
        if (parts[i] !== undefined && !wrong.length) continue;
        tell(i);
        const { got } = await ask({ turns: [{ who: 'person', text: `${work}\n\nNow only step ${i + 1}, all of it:\n${marked(steps[i]!)}${wrong.length ? `\n\nYour last try: ${last!.talk.steps[i]!.say}\nWhat was wrong with it: ${wrong.map((p) => p.what).join(' ')}` : ''}` }], shape: SAID, most: 700 }, '{"say": "..."}');
        parts[i] = got ?? parts[i];
      }
      parts[steps.length] ??= question && (await ask({ turns: [{ who: 'person', text: `${work}\n\nNow only the question at the end and its answer.` }], shape: ASKED, most: 400 }, '{"ask": "...", "answer": "..."}')).got;
      given = { steps: parts.slice(0, steps.length), question: parts[steps.length] };
    } else {
      const { text, got } = await ask({ turns, shape: TOLD, onText: (all) => tell(all.split(/"say"\s*:/).length - 1) }, '{"steps": [{"nr": 1, "say": "..."}], "question": {"ask": "...", "answer": "..."}}');
      given = got;
      turns.splice(1, turns.length, { who: 'ai', text });
    }
    const now = judge(given);
    if (!now) {
      [small, parts] = [true, []];
      continue;
    }
    if (!best || now.bad <= best.bad) best = now;
    if (!now.wrong.length) break;
    turns.push({ who: 'person', text: again(now.wrong) });
  }
  if (!best) throw new AiError('The AI could not say this lesson in the other language. Try again, or choose a bigger model.', 'broken');
  return finish(best, tries, tokens);
}
/** The same lesson in the other language, if it is there. Older boards in Hinglish have Hindi words on them, those are no use for English. */
export async function twinOf(store: Store, lesson: LessonRow, style: Style, lang: Lang, reader?: string): Promise<(TalkRow & { talk: Written }) | undefined> {
  const row = await written(store, lesson, style, lang === 'en' ? 'hi' : 'en', reader);
  return row?.state === 'ready' && row.hash === lesson.hash && row.talk && (lang === 'hi' || englishBoard((row.talk as Written).talk)) ? { ...row, talk: row.talk as Written } : undefined;
}
/** What an app has to do for a lesson that is there in the other language. */
export async function toRetellIn(store: Store, lesson: LessonRow, style: Style, lang: Lang, twin: Written): Promise<string> {
  const [pieces, place, how] = await Promise.all([piecesOf(store, lesson), placeOf(store, lesson), retelling(style, lang)]);
  return `${how}\n\n${(await reteller({ twin, pieces, place, style, lang })).work}`;
}
/** Takes the words that an app has found for a lesson in the other language. Gives back what should still be corrected, if anything. Without a talk everybody has this lesson already. */
export async function retellIn(store: Store, lesson: LessonRow, style: Style, lang: Lang, reader: string, given: unknown): Promise<{ talk?: Written; letter?: string }> {
  const [all, old, twin] = await Promise.all([store.talk(lesson.id, lang, style), store.talk(ownName(lesson.id, reader), lang, style), twinOf(store, lesson, style, lang, reader)]);
  if (all?.state === 'ready' && all.hash === lesson.hash) return {};
  if (!twin) throw new Refused('This lesson is not there in the other language any more. Call get_lesson again.');
  const [pieces, place] = await Promise.all([piecesOf(store, lesson), placeOf(store, lesson)]);
  const { judge, finish } = await reteller({ twin: twin.talk, pieces, place, style, lang });
  const got = judge(given);
  if (!got) throw new Refused(`This lesson has ${twin.talk.talk.steps.length} steps. Hand in the words of all of them, in the same order.`);
  const tries = (old?.state === 'ready' && old.hash === lesson.hash ? (old.talk as Written).tries : 0) + 1;
  const talk = finish(got, tries, { read: 0, wrote: 0 });
  await store.saveTalk({ lesson: ownName(lesson.id, reader), lang, style, hash: lesson.hash, state: 'ready', model: 'connector', made: Date.now(), talk });
  await store.count('lesson retold by a connected app');
  return got.wrong.length && tries < HEARD ? { talk, letter: again(got.wrong) } : { talk };
}

/** So often somebody's own AI hears what is still wrong. */
const HEARD = 3;
/** As the writer wrote it, without what was put right or added here. */
const asWritten = (t: Talk): Talk => Talk.parse({ ...t, steps: t.steps.map((s) => ({ ...s, draw: s.raw })) });
/**
 * Takes a lesson that somebody's own AI has written outside of here, in an app that is connected to us. given: the whole lesson, or with fix only the steps that it has corrected.
 * It goes through the same check and onto the same board. But nobody can prove which AI has written it, so only this reader gets it.
 * Gives back what should still be corrected, if anything. Without a talk everybody has this lesson already.
 */
export async function handIn(store: Store, lesson: LessonRow, style: Style, lang: Lang, reader: string, given: unknown, fix = false): Promise<{ talk?: Written; letter?: string }> {
  const [all, old] = await Promise.all([store.talk(lesson.id, lang, style), store.talk(ownName(lesson.id, reader), lang, style)]);
  if (all?.state === 'ready' && all.hash === lesson.hash) return {};
  const [pieces, place] = await Promise.all([piecesOf(store, lesson), placeOf(store, lesson)]);
  const before = old?.state === 'ready' && old.hash === lesson.hash ? (old.talk as Written) : undefined;
  return receive(store, { row: { lesson: ownName(lesson.id, reader), lang, style, hash: lesson.hash }, pieces, place, given, fix, ...(before ? { before } : {}) });
}
/** Checks what an app has handed in, puts it on the board and saves it. before: the try before this one. dress: what else belongs to it. */
export async function receive(store: Store, { row, pieces, place, given, fix, before, dress = (t) => t }: { row: { lesson: string; lang: Lang; style: Style; hash: string }; pieces: Piece[]; place: Place; given: unknown; fix: boolean; before?: Written; dress?: (t: Written) => Written }): Promise<{ talk: Written; letter?: string }> {
  const { lang, style } = row;
  if (fix && !before) throw new Refused('There is no lesson yet that could be corrected. Hand in the whole lesson first.');
  const { judge, finish } = await editor({ pieces, place, style, lang });
  let best: Judged;
  if (fix) {
    const was = asWritten(before!.talk);
    const [a, b] = [judge(was), judge(merge(was, Fix.parse(given)))];
    best = b.bad <= a.bad ? b : a;
  } else {
    const talk = Talk.parse(given);
    best = judge({ ...talk, steps: shorter(talk, length(pieces, place.kind)[1]) });
  }
  const tries = fix ? before!.tries + 1 : 1;
  const talk = dress(finish(best, tries, { read: 0, wrote: 0 }));
  await store.saveTalk({ ...row, state: 'ready', model: 'connector', made: Date.now(), talk });
  await store.count(fix ? 'lesson corrected by a connected app' : 'lesson written by a connected app');
  if (enough(best) || tries >= HEARD) return { talk };
  return { talk, letter: `The steps are now: ${best.talk.steps.map((s, i) => `${i + 1} ${s.name}`).join(', ')}.\n${letter(best)}` };
}
const flat = (t: string): string => wordsOf(t).map(bare).join(' ');
/** Small models begin a step with the sentences of the step before. Said once is enough. */
function once(steps: TalkStep[]): TalkStep[] {
  const said = new Set<string>();
  return steps.map((s) => {
    const all = s.say.split(/(?<=[.?!])\s+/);
    const old = all.map((x) => said.has(flat(x)));
    all.forEach((x) => said.add(flat(x)));
    // "Will it work?" may come again and again, but not as a part of a whole beginning that is repeated.
    const long = (x: string): boolean => wordsOf(x).length > 4;
    const run = old.includes(false) ? old.indexOf(false) : all.length;
    const begin = all.slice(0, run).some(long) ? run : 0;
    const fresh = all.filter((x, i) => i >= begin && !(old[i] && long(x)));
    return fresh.length === all.length || !fresh.some(long) ? s : resay(s, fresh.join(' '));
  });
}
/** "1. too slow" and "too slow" are the same thing on a board. */
const drawnText = (t: string): string => flat(t).replace(/^\d+ /, '');
/** What is drawn in the example that every writer gets to read. It stands in the last line. */
const drawnIn = (rules: string): Set<string> => new Set(Talk.parse(JSON.parse(rules.slice(rules.lastIndexOf('\n') + 1))).steps.flatMap((s) => s.draw.flatMap((d) => (d.text ? [drawnText(d.text)] : []))));
/** Small models also draw things from the example, in a lesson about something else. What neither the docs nor the lesson know is taken off the board, with everything that hangs on it. */
function foreign(steps: TalkStep[], example: Set<string>, source: string): TalkStep[] {
  const known = new Set(terms(`${source} ${steps.map((s) => s.say).join(' ')}`));
  const gone = new Set<string>();
  const strange = (op: Op): boolean => {
    const words = op.text && example.has(drawnText(op.text)) ? terms(op.text) : [];
    return words.length > 0 && !words.some((w) => known.has(w));
  };
  return steps.map((s, i) => {
    if (!i || s.fresh) gone.clear();
    return { ...s, draw: s.draw.filter((op) => {
      if (strange(op)) {
        if (op.do === 'box') gone.add(op.id!);
        return false;
      }
      if (op.do === 'box') gone.delete(op.id!);
      return ![op.from, op.to, ...(op.path ?? [])].some((id) => id !== undefined && gone.has(id));
    }) };
  });
}
/** Some writers do not find an end: a summary, the question once more, its answer, goodbye. What teaches nothing at the end of a lesson that is too long is cut off. most: words. */
function shorter({ steps, question }: Talk, most: number): TalkStep[] {
  const out = steps.filter((s, i) => !(i > 1 && question && flat(s.say) === flat(question.ask)));
  while (out.length > 4 && !out.at(-1)!.uses.length && out.reduce((n, s) => n + wordsOf(s.say).length, 0) > most) out.pop();
  return out;
}
/** Puts corrected steps back into their places. */
function merge(talk: Talk, fix: { steps: (TalkStep & { nr: number })[]; skipped: Talk['skipped'] }): Talk {
  const steps = new Map<number, TalkStep>(talk.steps.map((s, i) => [i + 1, s]));
  for (const { nr, ...s } of fix.steps) if (s.say) steps.set(nr, s); else steps.delete(nr);
  return { ...talk, steps: [...steps].sort((a, b) => a[0] - b[0]).map((x) => x[1]), skipped: fix.skipped.length ? fix.skipped : talk.skipped };
}

/** Models that everybody can use, and nobody can have trained or set up alone. Only their lessons go to all readers. Else a stranger could decide what others learn. */
const KNOWN = /^(gpt-\d|o\d|gemini-\d|claude-)/;
/** Ollama runs only on our own computer, so there it is us. */
export const trusted = (ai: Ai): boolean => ai.company === 'ollama' || (ai.company !== 'openrouter' && KNOWN.test(ai.model));
/** Good enough for everybody: the editor found nothing that is wrong, and hardly anything that is weak. */
export const good = ({ left }: Written): boolean => {
  const about = left.filter((p) => !p.what.startsWith(ON));
  return about.length < 4 && !about.some((p) => p.hard);
};

/** What this reader gets: the lesson that everybody gets, or else the one that was only good enough for them. If there is none, why it did not work. */
async function saved(store: Store, lesson: LessonRow, style: Style, lang: Lang, reader?: string): Promise<TalkRow | undefined> {
  const all = await store.talk(lesson.id, lang, style);
  if ((all?.state === 'ready' && all.hash === lesson.hash) || !reader) return all;
  return (await store.talk(ownName(lesson.id, reader), lang, style)) ?? all;
}
/** The saved lesson. One that was drawn in an older way gets today's board first. Its words stay, and with them its voice. */
export async function written(store: Store, lesson: LessonRow, style: Style, lang: Lang, reader?: string): Promise<TalkRow | undefined> {
  const row = await saved(store, lesson, style, lang, reader);
  const old = row?.talk as Written | undefined;
  if (row?.state !== 'ready' || !old || old.look === LOOK || row.hash !== lesson.hash) return row;
  const [pieces, doc] = await Promise.all([piecesOf(store, lesson), store.doc(lesson.doc)]);
  const board = draw(old.talk, pieces, doc?.title ?? '', style);
  const talk: Written = { ...old, ...laid(board, lang), left: [...old.left.filter((p) => !p.what.startsWith(ON)), ...troublesOf(board)] };
  const now = { ...row, talk };
  await store.saveTalk(now);
  return now;
}

/** Writes a lesson and saves it: for everybody if it is good, else only for this reader. If it is there in the other language, only its words are written, the board stays. Without a reader it is ours. A lesson that is there already is not written twice. */
export async function teach(store: Store, id: string, style: Style, lang: Lang, ai: Ai, onProgress?: (p: Progress) => void, reader?: string, /** The same lesson in the other language, if somebody is writing it right now. */ first?: Promise<unknown>): Promise<TalkRow | undefined> {
  await first?.catch(() => undefined);
  const lesson = await store.lesson(id);
  if (!lesson) return undefined;
  const old = await saved(store, lesson, style, lang, reader);
  if (old?.state === 'ready' && old.hash === lesson.hash) return old;
  const mine = reader ? ownName(id, reader) : id;
  const row = { lesson: id, lang, style, hash: lesson.hash, model: ai.model, made: Date.now() };
  try {
    const [pieces, place, twin] = await Promise.all([piecesOf(store, lesson), placeOf(store, lesson), twinOf(store, lesson, style, lang, reader)]);
    const how = { ai, pieces, place, style, lang, ...(onProgress ? { onProgress } : {}) };
    const talk = twin ? await retellLesson({ ...how, twin: twin.talk }) : await writeLesson(how);
    // A board that only one reader may see does not reach the others in another language either.
    const done: TalkRow = { ...row, lesson: trusted(ai) && good(talk) && (!twin || twin.lesson === id) ? id : mine, state: 'ready', made: Date.now(), talk };
    await store.saveTalk(done);
    await spent(store, 'lesson', talk);
    return done;
  } catch (e) {
    // That one key has no credits left is nobody else's business.
    const failed: TalkRow = { ...row, lesson: mine, state: 'failed', note: e instanceof AiError ? e.message : 'Something went wrong while writing. Try again.' };
    await store.saveTalk(failed);
    if (!(e instanceof AiError)) console.error('[engine] lesson', id, e);
    return failed;
  }
}
/** Notes that something new was written, and what it took. So one can see how much is saved by what is there already. */
export async function spent(store: Store, what: 'lesson' | 'answer', { tokens }: Written): Promise<void> {
  await store.count(`${what} written`);
  await store.count(`${what} tokens`, tokens.read + tokens.wrote);
}
