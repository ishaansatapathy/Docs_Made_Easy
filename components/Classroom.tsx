'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { styleOf, type Lang, type Style, type Timing } from '@/lib/class/types';
import { marksOf, setMark, tell, usePlace, type Place, type Way } from '@/lib/me';
import { inTime, minutes } from '@/lib/pace';
import { call, note, saveNote, useLive, type Course, type CourseChapter, type CourseLesson, type DocsText as Text, type DocsVoice, type DoubtState, type TalkState, type Trouble, type Voice } from '@/lib/course';
import type { Written } from '@/engine/write';
import { speakerOf, type Speaker } from '@/lib/speakers';
import { WAYS } from '@/lib/ways';
import { signIn } from './Account';
import { chooseAi } from './AiKey';
import { Copy } from './Connect';
import { DocsText } from './DocsText';
import { AskButton, Face, FullButton, LANGS, PickLang, Player, Stage, stopAll, STYLES, teacherOf, useSlow } from './Player';
import { useHome } from './Shell';
import { Sprite } from './Sprite';
import { askVoice, VoiceAsk, VoiceSwitch, type Piece } from './VoiceAsk';
import { PickVoice } from './Voices';
import { doorTo, holds, nameFor, SAY } from './YourAi';

/** Titles come from the docs, where code stands in `marks`. */
const bare = (title: string): string => title.replace(/`/g, '');
/** What the person has to do before it can go on. Else it is tried again. */
const WAYS_ON: Record<string, { name: string; go: () => void }> = {
  key: { name: 'Choose an AI', go: chooseAi },
  login: { name: 'Sign in', go: signIn },
  plan: { name: 'Get more docs', go: () => window.location.assign('/pricing') },
};
interface Now extends CourseLesson { chapter: CourseChapter; nr: number }
/** who: the chosen voice. Only calm lessons can be spoken by more than one. */
interface How { style: Style; lang: Lang; who?: Speaker }
const inLang = (lang: Lang): string => LANGS.find(([l]) => l === lang)![1];
/** What the player shows. of: the lesson in one style. Both languages share its board. */
interface Shown { of: string; key: string; talk: Written; lang: Lang; sound?: Sound }
interface Sound { audio: string; time: Timing[]; slow?: boolean }

/** The style and the language: from the address, or as the person had them the last time. */
function useHow(): How {
  const params = useSearchParams();
  const usual = note<How>('how', { style: 'story', lang: 'en' });
  const style = styleOf(params.get('style') ?? usual.style);
  return { style, lang: params.has('lang') ? (params.get('lang') === 'hi' ? 'hi' : 'en') : usual.lang, ...(style === 'soft' ? { who: speakerOf(params.get('who') ?? usual.who) } : {}) };
}

/** Docs as a course: on the left the lessons, on the board the lesson itself, below it the docs word for word. first: what the page knew already when it came. */
export function Classroom({ id, first, place }: { id: string; first?: Course; place?: Place }) {
  const { now: course, trouble } = useLive<Course>(`/api/docs/${id}`, (c) => c.state === 'reading', first);
  const there = usePlace(id, course?.state === 'ready', place);
  const { style, lang } = useHow();
  const voicePath = `/api/docs/${id}/voice?style=${style}&lang=${lang}`;
  const { now, again } = useLive<DocsVoice>(course?.state === 'ready' ? voicePath : undefined, () => false);
  // The last answer stays while the one for another style is on its way.
  const [last, setLast] = useState<DocsVoice>();
  useEffect(() => {
    if (now) setLast(now);
  }, [now]);
  const price = now ?? last;
  /** What is on the board now. A voice can be only for this. */
  const [here, setHere] = useState<Piece>();
  /** Our own voice costs nothing, so every lesson has it until somebody turns it off. That counts for all docs. */
  const [on, setOn] = useState(() => note('voice', true));
  const free = price?.state === 'free';
  const voice = free ? <VoiceSwitch on={on} turn={(yes) => { saveNote('voice', yes); setOn(yes); }} /> : course && price && price.state !== 'off' && <VoiceAsk course={course} price={price} here={here} agree={async (most) => again(await call<DocsVoice>(voicePath, { json: { most } }))} look={again} />;
  if (course?.state === 'ready') return there ? <Lessons course={course} free={free} agreed={free ? Number(on) : price && price.state !== 'off' ? price.agreed : 0} tell={setHere} voice={voice} /> : <Empty />;
  if (trouble || course?.state === 'failed' || course?.state === 'stopped') return <Lost why={trouble?.message ?? course?.note ?? 'The reading stopped in the middle. Give us the link once more.'} />;
  return course ? <Reading course={course} /> : <Empty />;
}

/** The place of a lesson, as long as nobody knows which one. */
export const Empty = () => <div className="page page--lesson" aria-busy="true"><div className="empty__title" /><div className="empty__board" /></div>;

function Lost({ why }: { why: string }) {
  return (
    <div className="page room__state">
      <Sprite name="dev-confused" play={[0, 1, 2, 3, 4, 5, 6, 7]} fps={6} className="room__figure" eager />
      <div>
        <h1>That did not work.</h1>
        <p className="page__lead">{why}</p>
        <Link className="btn" href="/learn">Try another link</Link>
      </div>
    </div>
  );
}
function Reading({ course }: { course: Course }) {
  return (
    <div className="page room__state" role="status">
      <Sprite name="student-read" play={[0, 0, 1, 2, 3, 4, 5, 5]} fps={8} className="room__figure" eager />
      <div>
        <h1>Reading the docs</h1>
        <p className="page__lead">{course.total > 1 ? `${course.done} of ${course.total} pages. Every one of them, so nothing is missing later.` : 'Looking for the table of contents.'}</p>
        <div className="room__bar"><i style={{ scale: `${course.total ? Math.max(0.02, course.done / course.total) : 0.02} 1` }} /></div>
      </div>
    </div>
  );
}

function Lessons({ course, agreed, free, tell: show, voice: ask }: { course: Course; /** The credits somebody has agreed to. With a free voice 1 if it is on. */ agreed: number; free: boolean; /** Says what is on the board. */ tell: (piece: Piece) => void; voice: ReactNode }) {
  const { slot } = useHome();
  const params = useSearchParams();
  const { style, lang, who } = useHow();
  /** Nobody has chosen a teacher yet. Then that comes before the first lesson. */
  const [fresh, setFresh] = useState(() => !params.has('style') && !note<How | null>('how', null));
  const all = useMemo(() => course.chapters!.flatMap((c) => c.lessons.map((l, i): Now => ({ ...l, chapter: c, nr: i + 1 }))), [course]);
  /** The lessons that one goes through. What stands beside them in the docs, like thanks and links, is only opened by hand. */
  const main = useMemo(() => (all.some((l) => l.kind !== 'aside') ? all.filter((l) => l.kind !== 'aside') : all), [all]);
  /** Where the person had stopped when they came. */
  const [kept] = useState(() => marksOf(course.id));
  const way: Way = params.has('way') ? (params.get('way') === 'all' ? 'all' : 'parts') : kept.way ?? 'parts';
  const lesson = all.find((l) => l.id === (params.get('lesson') ?? kept[way]?.lesson ?? note(`last ${course.id}`, ''))) ?? main[0]!;
  const path = (l: string, s = style, g = lang): string => `/api/lessons/${l}/talk?style=${s}&lang=${g}`;

  const { now: talk, trouble, again } = useLive<TalkState>(path(lesson.id), waits);
  const { now: docs } = useLive<Text>(`/api/lessons/${lesson.id}`, () => false);
  const [refused, setRefused] = useState<{ path: string; trouble: Trouble }>();
  const [seen, setSeen] = useState(() => new Set(note<string[]>(`seen ${course.id}`, [])));
  const [over, setOver] = useState('');
  /** The lesson that was asked for. It is written at once if it does not exist yet. */
  const [asking, setAsking] = useState('');
  /** How far the lesson is that runs now: with its second step the next ones are made ready. */
  const [begun, setBegun] = useState({ path: '', half: false });
  const sound = useRef(false);
  const jump = useRef<((step?: number) => void) | null>(null);
  const at = all.findIndex((l) => l.id === lesson.id);
  const later = all.slice(at + 1).filter((l) => l.kind !== 'aside');
  const next = later[0];

  /** The step that was reached in every lesson, so one goes on there. names: the steps of that board. */
  const reached = useRef(new Map<string, { step: number; names?: string }>());
  const spotOf = (to: Way): void => {
    const spot = marksOf(course.id)[to];
    if (spot) reached.current.set(`${spot.lesson} ${style}`, { step: spot.step });
  };
  /** The lesson at which this visit began in the middle. */
  const [back, setBack] = useState(() => {
    spotOf(way);
    return kept[way]?.step ? kept[way].lesson : '';
  });
  /** hand: not by itself, but because somebody wanted it. Only that can be taken back with the browser. */
  const go = (what: Partial<How & { lesson: string; way: Way }>, hand = true): void => {
    const { who: voice = who, ...to } = { lesson: lesson.id, style, lang, way, ...what };
    const by: Record<string, string> = to.style === 'soft' && voice ? { who: voice } : {};
    setBack('');
    setMark(course.id, to.way, { lesson: to.lesson, step: reached.current.get(`${to.lesson} ${to.style}`)?.step ?? 0 });
    setAsking(path(to.lesson, to.style, to.lang));
    // Whoever tries another teacher finds the voice again that they had chosen.
    saveNote('how', { ...note<object>('how', {}), style: to.style, lang: to.lang, ...by });
    saveNote(`last ${course.id}`, to.lesson);
    tell({ docs: [{ doc: course.id, lesson: to.lesson, style: to.style, lang: to.lang }] });
    window.history[hand ? 'pushState' : 'replaceState'](null, '', `?${new URLSearchParams({ ...to, ...by }).toString()}`);
  };
  /** Where the whole docs go on. The first time that is the first lesson that has not been seen yet, so nothing comes twice. */
  const wholeAt = main.find((l) => l.id === marksOf(course.id).all?.lesson) ?? main.find((l) => !seen.has(l.id)) ?? main[0]!;
  /** Changes between the whole docs and the chapters. Each goes on where it was left. */
  const turn = (to: Way): void => {
    if (to === way) return;
    spotOf(to);
    go({ way: to, lesson: to === 'all' ? wholeAt.id : all.find((l) => l.id === marksOf(course.id).parts?.lesson)?.id ?? lesson.id });
  };
  const write = async (): Promise<void> => {
    const at = path(lesson.id);
    setAsking(at);
    setRefused(undefined);
    try {
      again(await call<TalkState>(at, { ai: true }));
    } catch (e) {
      setRefused({ path: at, trouble: e as Trouble });
    }
    setAsking((was) => (was === at ? '' : was));
  };
  useEffect(() => {
    if (talk?.state === 'none' && asking === path(lesson.id)) void write();
    // It starts once, when the engine says that there is no lesson yet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [talk?.state, lesson.id, style, lang]);

  // Whoever wants a voice wants to hear it.
  useEffect(() => {
    if (agreed || free) sound.current = !!agreed;
  }, [agreed, free]);

  /** What is wanted now. A lesson can still run in the other language until this one is there. */
  const wanted = useRef('');
  /** A player keeps what it was given first. Through this it always gets what counts now. */
  const latest = useRef({ way, go });
  useEffect(() => {
    wanted.current = path(lesson.id);
    latest.current = { way, go };
  });
  const of = `${lesson.id} ${style}`;
  const onSeen = (share: number, played: boolean, { steps }: Written['lesson']): void => {
    const step = share === 1 ? 0 : Math.round(share * steps.length);
    reached.current.set(of, { step, names: stepsOf(steps) });
    if (step !== kept[way]?.step) setBack('');
    const mine = wanted.current === path(lesson.id);
    // Whoever comes back after the end of a lesson begins with the next one.
    if (played && mine) setMark(course.id, latest.current.way, share === 1 && next ? { lesson: next.id, step: 0 } : { lesson: lesson.id, step });
    if (share === 1) {
      setOver(path(lesson.id));
      if (!seen.has(lesson.id)) tell({ docs: [{ doc: course.id, seen: [lesson.id] }] });
      setSeen((was) => {
        const now = new Set(was).add(lesson.id);
        saveNote(`seen ${course.id}`, [...now]);
        return now;
      });
    }
    if (share && mine) setBegun({ path: path(lesson.id), half: share >= 0.4 });
    // In one go: after a short breath the next lesson begins by itself. Not while somebody asks something, or listens to an answer.
    if (share === 1 && played && next && latest.current.way === 'all') setTimeout(() => {
      if (wanted.current === path(lesson.id) && latest.current.way === 'all' && !document.querySelector('.ask input:focus, .doubt__wait, .doubt__app, .doubt [data-on], dialog[open]')) latest.current.go({ lesson: next.id }, false);
    }, 700);
  };

  const wrong = refused?.path === path(lesson.id) ? refused.trouble : trouble;
  const ready = talk?.state === 'ready' ? talk.talk : undefined;
  const voice = useVoice('lesson', lesson.id, { style, lang, ...(who ? { who } : {}) }, !!ready, agreed, free, sound);
  const { piece } = voice;
  useEffect(() => show(piece), [piece, show]);
  const shown: Shown | undefined = ready && !voice.wait ? { of, key: `${path(lesson.id)} ${voice.key}`, talk: ready, lang, ...(voice.sound ? { sound: voice.sound } : {}) } : undefined;
  const [last, setLast] = useState<Shown>();
  /** The recording in another pace that may come onto the board now. */
  const [paced, setPaced] = useState('');
  // Another language, or a voice that is still recorded: the lesson runs on until the new one is there. Only if the person has to do something, the board makes room for it.
  const coming = !wrong && (!talk || talk.state === 'ready' || talk.state === 'writing' || (talk.state === 'none' ? asking === path(lesson.id) : talk.state === 'asked' && (talk.listens || talk.step !== 'open')));
  // The same lesson in another pace comes in where the next step begins, so nothing is heard twice.
  const held = !!shown && last?.of === of && last.lang === lang && !!last.sound && !!shown.sound && !!last.sound.slow !== !!shown.sound.slow && paced !== shown.key;
  const board = held ? last : shown ?? (coming && last?.of === of ? last : undefined);
  useEffect(() => {
    if (board) setLast(board);
    // The key says everything about it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board?.key]);
  useEffect(() => {
    if (held && !document.querySelector('.room .player[data-on]')) setPaced(shown.key);
  }, [held, shown?.key]);
  const change = talk?.state === 'writing' && talk.doing !== 'retelling' && talk.doing !== 'waiting' ? `Writing it in ${inLang(lang)}` : `Changing to ${inLang(lang)}${talk?.state === 'writing' && talk.steps.length ? `, ${talk.steps.length} of ${board?.talk.lesson.steps.length}` : ''}`;
  const top = (
    <>
      <div className="player__title"><b>{bare(lesson.chapter.title)}</b><span>{way === 'all' && main.includes(lesson) ? `${main.indexOf(lesson) + 1} of ${main.length}, ${inTime(minutes([lesson, ...later]))} left` : `Lesson ${lesson.nr} of ${lesson.chapter.lessons.length}`}</span></div>
      <PickLang lang={lang} pick={(l) => go({ lang: l })} />
      {board && !shown && !ready ? <span className="player__sound is-on" role="status">{change}</span> : voice.button}
      {board && !shown && ready && voice.wait && <button type="button" className="player__skip" onClick={voice.wait}>Start without it</button>}
      <AskButton />
    </>
  );
  const list = <Chapters course={course} now={lesson} seen={seen} open={(l) => go({ lesson: l })} />;
  const ways = <Ways way={way} turn={turn} main={main} at={wholeAt} part={all.find((l) => l.id === (way === 'parts' ? lesson.id : marksOf(course.id).parts?.lesson))} />;
  const going = begun.path === path(lesson.id);
  return (
    <div className="page page--lesson room">
      {slot && createPortal(<><h2 className="side__docs">{/^https?:/.test(course.url) ? <a href={course.url} target="_blank" rel="noreferrer" title="Open the original">{course.title}</a> : course.title}</h2>{ways}{list}</>, slot)}
      <div className="lesson__head">
        <h1>{bare(lesson.title)}</h1>
        {ask}
        <PickVoice style={style} lang={lang} {...(who ? { who } : {})} first={fresh} pick={(s, l, w) => { setFresh(false); go({ style: s, lang: l, ...(w ? { who: w } : {}) }); }} />
        {ways}
      </div>
      <Stage>
        {board
          ? <Player key={board.key} lesson={board.talk.lesson} time={board.talk.time} {...board.sound} lang={board.lang} {...(who ? { who } : {})} title={board.talk.title} keepSound={sound} top={top} side={list} jump={jump} onSeen={(share, played) => { onSeen(share, played, board.talk.lesson); if (held && share < 1) setPaced(shown.key); }} begin={() => {
            const was = reached.current.get(board.of);
            return was && (!was.names || was.names === stepsOf(board.talk.lesson.steps)) ? was.step : 0;
          }} />
          : <Waiting style={style} {...(who ? { who } : {})} top={top} side={list} {...(talk ? { talk } : {})} {...(wrong ? { wrong } : {})} asked={asking === path(lesson.id)} words={lesson.words} write={() => void write()} {...(ready && voice.wait ? { silent: voice.wait } : {})} lang={lang} />}
      </Stage>
      {going && later.slice(0, way === 'all' ? 2 : 1).map((l, i) => <Ahead key={path(l.id)} id={l.id} path={`${path(l.id)}&ahead=${i + 1}`} style={style} lang={lang} {...(who ? { who } : {})} free={free} voice={!!agreed && (free || begun.half)} />)}
      {way === 'all' && <Along course={course} now={lesson} open={(l) => go({ lesson: l })} />}
      {back === lesson.id && board && <p className="room__back" role="status">You go on where you stopped. <button type="button" className="textlink" onClick={() => { setBack(''); jump.current?.(0); }}>From the start</button></p>}
      <Doubts key={lesson.id} course={course} lesson={lesson} style={style} lang={lang} {...(who ? { who } : {})} sound={sound} agreed={agreed} free={free} step={() => reached.current.get(of)?.step ?? 0}
        goOn={() => { document.querySelector('.room .player')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); jump.current?.(); }}
        next={next ? <button type="button" className={`btn room__next ${over === path(lesson.id) ? 'is-now' : ''}`} onClick={() => go({ lesson: next.id })}>Next: {bare(next.title)}</button> : over === path(lesson.id) && <p className="room__end">That was all of it.</p>} />
      {board?.talk.talk.question && <Think key={`${board.of} ${board.lang}`} {...board.talk.talk.question} />}
      <section className="room__docs">
        <div className="room__docshead">
          <h2>What the docs say</h2>
          <p>Word for word. {board ? 'The numbers are the steps that teach it.' : `This lesson covers ${lesson.words} words.`} {docs && /^https?:/.test(docs.url) && <a href={docs.url} target="_blank" rel="noreferrer">Open the original</a>}</p>
          <p className="room__held">{course.held!.toLocaleString('en')} of {course.blocks!.toLocaleString('en')} pieces of these docs are in a lesson.{course.failed ? ` ${course.failed === 1 ? 'One page' : `${course.failed} pages`} could not be read.` : ''}</p>
        </div>
        {docs && <DocsText docs={docs} {...(board ? { taught: board.talk.pieces } : {})} jump={(s) => { document.querySelector('.room .player')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); jump.current?.(s); }} />}
      </section>
    </div>
  );
}

/** The same steps, the same board. */
const stepsOf = (steps: { name: string }[]): string => steps.map((s) => s.name).join('|');
const voiceOf = (id: string, { style, lang, who }: How, slow: boolean): string => `/api/lessons/${id}/voice?style=${style}&lang=${lang}${who ? `&who=${who}` : ''}${slow ? '&pace=slow' : ''}`;
/**
 * The recorded voice of a lesson. If somebody has agreed to a voice for these docs, or for this lesson alone, it is recorded by itself.
 * wait: the lesson waits for it. Calling it starts the lesson in silence. sound: for the player.
 */
function useVoice(what: Piece['what'], id: string, how: How, on: boolean, agreed: number, free: boolean, sound: RefObject<boolean>): { piece: Piece; key: string; wait?: () => void; sound?: Sound; button?: ReactNode } {
  // An answer is short: it stays in the pace in which it began.
  const slow = useSlow();
  const [first] = useState(slow);
  const own = voiceOf(id, how, what === 'answer' ? first : slow);
  /** The same words in the pace one had before. They are heard until the recording in the new pace is there. */
  const of = voiceOf(id, how, false);
  const [had, setHad] = useState<{ of: string; key: string; sound: Sound }>();
  // The number is only there to ask again when somebody has agreed.
  const path = `${own}&agreed=${agreed}`;
  /** So many credits were agreed to for this one alone, also before it is written. */
  const [once, setOnce] = useState<Record<string, number>>({});
  const most = once[own] ?? (free && agreed ? 1 : undefined);
  const piece = useMemo((): Piece => ({ what, path: own, yes: (n) => {
    setSilent('');
    setRefused(undefined);
    tried.current = '';
    setOnce((was) => ({ ...was, [own]: n }));
  } }), [what, own]);
  const { now, trouble, again } = useLive<Voice>(on ? path : undefined, (v) => v.state === 'recording');
  const [refused, setRefused] = useState<{ path: string; why: Trouble }>();
  const [silent, setSilent] = useState('');
  const tried = useRef('');
  const record = async (): Promise<void> => {
    setRefused(undefined);
    try {
      again(await call<Voice>(path, most ? { json: { most } } : { method: 'POST' }));
      if (had?.of !== of) sound.current = true;
    } catch (e) {
      setRefused({ path, why: e as Trouble });
    }
  };
  const no = refused?.path === path ? refused.why : undefined;
  const why = no?.message ?? (now?.state === 'none' ? now.note : undefined);
  const next = now?.state === 'none' && (now.may || !!most) && !why;
  useEffect(() => {
    if (!next || tried.current === path) return;
    tried.current = path;
    void record();
    // Once for every lesson. What went wrong is tried again with a click.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [next, path, most]);

  const quiet = silent === path;
  const ready = now?.state === 'ready' ? now : undefined;
  useEffect(() => {
    if (ready) setHad({ of, key: ready.audio, sound: { audio: ready.audio, time: ready.time, ...(ready.slow ? { slow: true } : {}) } });
    // The name of the sound says everything about it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready?.audio, of]);
  if (now?.state === 'ready' && !quiet) return { piece, key: now.audio, sound: { audio: now.audio, time: now.time, ...(now.slow ? { slow: true } : {}) } };
  if (had?.of === of && (agreed || most) && !trouble && !why && (!now || now.state === 'recording' || next)) return { piece, key: had.key, sound: had.sound, button: <span className="player__sound is-on" role="status">{slow ? 'Slowing the voice down' : 'Changing the pace'}</span> };
  if (now?.state === 'ready') return { piece, key: '', button: <button type="button" className="player__sound" onClick={() => { sound.current = true; setSilent(''); }}>Play it with the voice</button> };
  if (now?.state === 'recording' || next) return { piece, key: '', ...(quiet ? {} : { wait: () => setSilent(path) }), button: <span className="player__sound is-on" role="status">{now?.state === 'recording' && now.waking ? 'The voice is waking up, about 4 minutes' : 'Recording the voice'}</span> };
  // The yes is noted, and the voice comes as soon as the lesson is written.
  if (!on) return { piece, key: '', ...(most ? { button: <span className="player__sound is-on">With a voice</span> } : {}) };
  // For a moment nobody knows whether there is a voice. Whoever wants one waits for the answer.
  if (!now && !trouble) return { piece, key: '', ...(agreed || most ? { wait: () => setSilent(path) } : {}) };
  if (now?.state !== 'none') return { piece, key: '' };
  const add = (): void => (now.cost ? askVoice(piece) : piece.yes(1));
  // Without a yes, or with one that was too small, the question comes again. Everything else is only tried once more.
  return { piece, key: '', button: why && no?.kind !== 'price' && (now.may || most) ? <button type="button" className="player__sound" title={why} onClick={() => void record()}>{`${why} Try again`}</button> : <button type="button" className="player__sound" onClick={add}>{no?.kind === 'price' ? `${why} Ask again` : now.cost ? `Add a voice, ${now.cost.toLocaleString('en')} credits` : 'Add a voice'}</button> };
}

/** Makes a lesson ready while another one runs, with its voice. There is nothing to see. path: with the number that says how soon it is needed. */
function Ahead({ id, path, free, voice, ...how }: How & { id: string; path: string; free: boolean; /** Whether it gets a voice already. */ voice: boolean }) {
  const { now, again } = useLive<TalkState>(path, waits);
  const spoken = voiceOf(id, how, useSlow());
  const { now: sound } = useLive<Voice>(voice && now?.state === 'ready' ? spoken : undefined, () => false);
  const tried = useRef(new Set<string>());
  const once = (what: string, does: () => Promise<unknown>): void => {
    if (tried.current.has(what)) return;
    tried.current.add(what);
    // If it does not work, the lesson says so when it is opened.
    does().catch(() => undefined);
  };
  useEffect(() => {
    if (now?.state === 'none') once(path, async () => again(await call<TalkState>(path, { ai: true })));
    if (sound?.state === 'none' && (free || sound.may)) once(spoken, () => call(spoken, free ? { json: { most: 1 } } : { method: 'POST' }));
    // Once for what is known now.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now?.state, sound?.state, path, spoken]);
  return null;
}

/** The two ways through the docs. Each goes on where it was left. at: where the whole docs go on, part: the lesson that was opened last on its own. */
function Ways({ way, turn, main, at, part }: { way: Way; turn: (to: Way) => void; main: Now[]; at: Now; part?: Now }) {
  const i = main.indexOf(at);
  return (
    <div className="ways" role="group" aria-label="How to go through these docs">
      <button type="button" aria-pressed={way === 'all'} onClick={() => turn('all')}>
        <b>The complete docs<span> at once</span></b>
        <small>{i ? `Goes on at lesson ${i + 1} of ${main.length}` : `${main.length} lessons, about ${inTime(minutes(main))}`}</small>
        <span className="meter" aria-hidden="true"><i style={{ scale: `${i / main.length} 1` }} /></span>
      </button>
      <button type="button" aria-pressed={way === 'parts'} onClick={() => turn('parts')}>
        <b>Chapter by chapter</b>
        <small>{part && way === 'all' ? `Goes on at: ${bare(part.title)}` : 'You choose every lesson'}</small>
      </button>
    </div>
  );
}
/** The complete docs as one line, with a piece for every chapter. */
function Along({ course, now, open }: { course: Course; now: Now; open: (lesson: string) => void }) {
  return (
    <nav className="along" aria-label="Chapters">
      {course.chapters!.map((c) => {
        const lessons = c.lessons.filter((l) => l.kind !== 'aside');
        if (!lessons.length) return null;
        const here = c.nr === now.chapter.nr;
        const done = here ? Math.max(0, lessons.findIndex((l) => l.id === now.id)) / lessons.length : c.nr < now.chapter.nr ? 1 : 0;
        return <button key={c.nr} type="button" title={bare(c.title)} aria-label={bare(c.title)} aria-current={here ? 'true' : undefined} style={{ flexGrow: lessons.length, '--done': done } as CSSProperties} onClick={() => open(lessons[0]!.id)} />;
      })}
    </nav>
  );
}

/** All chapters, one of them open. */
function Chapters({ course, now, seen, open }: { course: Course; now: Now; seen: Set<string>; open: (lesson: string) => void }) {
  const [shown, setShown] = useState<{ of: number; chapter: number }>({ of: now.chapter.nr, chapter: now.chapter.nr });
  // It goes along when the next lesson is in another chapter.
  const chapter = shown.of === now.chapter.nr ? shown.chapter : now.chapter.nr;
  const room = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const [el, box] = [room.current?.querySelector<HTMLElement>('[aria-current]'), room.current];
    if (!el || !box) return;
    const [a, b] = [el.getBoundingClientRect(), box.getBoundingClientRect()];
    if (a.top < b.top || a.bottom > b.bottom) box.scrollTop += a.top - b.top - b.height / 3;
  }, [now.id]);
  return (
    <nav className="course" aria-label="Lessons" ref={room}>
      {course.chapters!.map((c) => (
        <section key={c.nr}>
          <button type="button" className="course__chapter" aria-expanded={c.nr === chapter} onClick={() => setShown({ of: now.chapter.nr, chapter: c.nr === chapter ? 0 : c.nr })}><span>{bare(c.title)}</span><small>{c.lessons.filter((l) => seen.has(l.id)).length}/{c.lessons.length}</small></button>
          {c.nr === chapter && (
            <ol>
              {c.lessons.map((l, i) => (
                <li key={l.id} aria-current={l.id === now.id ? 'true' : undefined} className={l.kind === 'aside' ? 'is-soft' : undefined}><button type="button" className="course__open" onClick={() => open(l.id)}><i>{seen.has(l.id) ? '✓' : i + 1}</i><span>{bare(l.title)}</span></button></li>
              ))}
            </ol>
          )}
        </section>
      ))}
    </nav>
  );
}

/** The app of the person writes it. Either it is there already, or they have to open it. */
function ByApp({ app, step, listens, same }: { app: string; step: 'open' | 'taken' | 'fixing'; listens: boolean; same?: boolean }) {
  const name = nameFor(app);
  const door = doorTo(app);
  if (step !== 'open' || listens) return (
    <>
      <p className="wait__title">{step === 'fixing' ? 'Checking it against the docs' : `${name[0]!.toUpperCase()}${name.slice(1)} is ${step === 'open' ? 'about to write it' : 'writing it'}`}</p>
      <ol><li className="wait__now" /></ol>
      <p className="wait__small">{same ? 'The board is there already, only the words change. It opens here by itself.' : 'It opens here by itself. This takes a minute or two.'}</p>
    </>
  );
  return (
    <>
      <p className="wait__title">Open {name} and write this:</p>
      <Copy text={SAY} />
      {door && <a className="btn btn--sun door" href={door}>Open {app}</a>}
      <p className="wait__small">{holds(app) ? 'Once is enough. It stays connected and writes every lesson that you open here.' : 'It then writes every lesson that you open here.'}</p>
    </>
  );
}
/** Whether it is worth asking again. */
const waits = (t: { state: string }): boolean => t.state === 'writing' || t.state === 'asked';

/** The empty board: before a lesson is written, and while it is. */
function Waiting({ style, lang, who, top, side, talk, wrong, asked, words, write, silent }: How & { top: ReactNode; side: ReactNode; talk?: TalkState; wrong?: Trouble; asked: boolean; words: number; write: () => void; /** The lesson is written and only its voice is missing. This starts it without. */ silent?: () => void }) {
  const bad = asked ? undefined : wrong?.message ?? (talk?.state === 'failed' ? talk.note ?? 'The lesson could not be written.' : undefined);
  const way = WAYS_ON[wrong?.kind ?? ''];
  const same = talk?.state === 'writing' && talk.doing === 'retelling';
  const busy = !bad && (talk?.state === 'writing' || (asked && talk?.state !== 'asked'));
  return (
    <div className="player player--wait">
      <header className="player__top">{top}</header>
      <aside className="player__side">{side}<Face style={style} {...(who ? { who } : {})} /></aside>
      <div className="player__svg wait" role="status">
        {bad ? (
          <>
            <p className="wait__title">{wrong?.kind === 'key' ? 'Which AI should write your lessons?' : bad}</p>
            {wrong?.kind === 'key' ? <div className="wait__two"><Link className="btn btn--sun" href="/learn/ai">Connect Claude or Codex</Link><button type="button" className="btn wait__plain" onClick={chooseAi}>Use an AI key</button></div>
              : <button type="button" className="btn btn--sun" onClick={way?.go ?? write}>{way?.name ?? 'Try again'}</button>}
          </>
        ) : silent && talk?.state === 'ready' ? (
          <>
            <p className="wait__title">Recording the voice</p>
            <ol>{talk.talk.lesson.steps.map((s, i) => <li key={`${i} ${s.name}`}>{s.name}</li>)}<li className="wait__now" /></ol>
            <button type="button" className="btn btn--small btn--plain" onClick={silent}>Start without it</button>
          </>
        ) : talk?.state === 'asked' ? <ByApp {...talk} /> : busy ? (
          <>
            <p className="wait__title">{talk?.state === 'writing' && talk.doing === 'correcting' ? 'Checking it against the docs' : same ? `Changing to ${inLang(lang)}` : 'Preparing the board'}</p>
            <ol>{talk?.state === 'writing' && talk.steps.map((s, i) => <li key={`${i} ${s}`}>{s}</li>)}<li className="wait__now" /></ol>
          </>
        ) : talk ? (
          <>
            <p className="wait__title">Ready when you are.</p>
            <button type="button" className="btn btn--sun" onClick={write}>Teach me this</button>
          </>
        ) : null}
      </div>
      <FullButton />
      <div className="player__bar"><p className="player__say">{bad || talk?.state === 'asked' ? '' : silent ? 'The voice is recorded once. The next time this lesson starts right away.' : same ? 'The board is there already, only the words change.' : busy ? `Reading ${words} words of the docs and planning what to draw. The first time takes a moment, after that it is saved.` : `${words} words of docs become a lesson of about ${inTime(minutes([{ words }]))}.`}</p></div>
    </div>
  );
}

function Think({ ask, answer }: { ask: string; answer: string }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="think">
      <h2>Think about it</h2>
      <p>{ask}</p>
      {open ? <p className="think__answer">{answer}</p> : <button type="button" className="btn btn--small btn--plain" onClick={() => setOpen(true)}>Show the answer</button>}
    </section>
  );
}

interface Asked extends How { nr: number; question: string; /** Not there yet: the question is on its way. */ id?: string; /** Asked at an earlier visit. It opens with a click. */ old?: boolean }
/** Questions about the lesson. Asking stops it, and after the answer it goes on. next: what stands beside the field. */
function Doubts({ course, lesson, style, lang, who, sound, agreed, free, step, goOn, next }: How & { course: Course; lesson: Now; sound: RefObject<boolean>; agreed: number; free: boolean; /** Where the lesson is now, from 0. */ step: () => number; goOn: () => void; next: ReactNode }) {
  const place = `asked ${lesson.id}`;
  const [asked, setAsked] = useState<Asked[]>(() => note<Asked[]>(place, []).map((a, i) => ({ ...a, nr: -i, old: true })));
  const [trouble, setTrouble] = useState<Trouble>();
  const way = WAYS_ON[trouble?.kind ?? ''];
  const count = useRef(0);
  const ask = (e: FormEvent<HTMLFormElement>): void => {
    e.preventDefault();
    const form = e.currentTarget;
    const question = String(new FormData(form).get('question') ?? '').trim();
    if (question.length < 2) return;
    form.reset();
    // The question is not lost if it does not work: it stands in the field again.
    void send(question, () => {
      const field = form.elements.namedItem('question');
      if (field instanceof HTMLInputElement) field.value ||= question;
    });
  };
  const send = async (question: string, lost?: () => void): Promise<void> => {
    const nr = ++count.current;
    setTrouble(undefined);
    stopAll();
    setAsked((was) => [{ nr, question, style, lang, ...(who ? { who } : {}) }, ...was]);
    try {
      const { id } = await call<{ id: string }>(`/api/docs/${course.id}/ask`, { json: { lesson: lesson.id, step: step(), question, style, lang }, ai: true });
      setAsked((was) => was.map((a) => (a.nr === nr ? { ...a, id } : a)));
      // The answers are saved. This browser and the account remember which ones belong to the lesson.
      tell({ asked: [{ id, lesson: lesson.id, question, style, lang }] });
      saveNote(place, [{ id, question, style, lang, ...(who ? { who } : {}) }, ...note<object[]>(place, [])].slice(0, 12));
    } catch (x) {
      setAsked((was) => was.filter((a) => a.nr !== nr));
      lost?.();
      setTrouble(x as Trouble);
    }
  };
  return (
    <section className="doubts">
      <div className="room__after">
        <form className="ask" onSubmit={ask}>
          <h2>Something unclear? Ask.</h2>
          <div>
            <input name="question" type="text" maxLength={400} autoComplete="off" aria-label="Your question about this lesson" placeholder="Why is it done like this?" onFocus={stopAll} />
            <button className="btn" type="submit">Ask</button>
          </div>
          <p role="status">{trouble ? <>{trouble.message} {way && <button type="button" className="textlink" onClick={way.go}>{way.name}</button>}</> : `The lesson waits. The answer is drawn and spoken ${style === 'soft' ? `by ${teacherOf(style, who).name}` : `in ${STYLES[style].label}`}.`}</p>
          <div className="ask__ways" role="group" aria-label="Explain this step in another way">
            <span>Still stuck? Try another way:</span>
            {WAYS.map((w) => <button key={w.name} type="button" onClick={() => void send(w.ask)}>{w.name}</button>)}
          </div>
        </form>
        {next}
      </div>
      {asked.map(({ id, old, ...a }) => old ? <button key={a.nr} type="button" className="doubt__old" onClick={() => setAsked((was) => was.map((x) => (x.nr === a.nr ? { ...x, old: false } : x)))}>{a.question}</button>
        : id ? <Doubt key={a.nr} {...a} id={id} sound={sound} agreed={agreed} free={free} goOn={goOn} /> : <article key={a.nr} className="doubt"><h3>{a.question}</h3><Looking /></article>)}
    </section>
  );
}
const Looking = ({ what = 'Looking it up in the docs' }: { what?: string }) => <p className="doubt__wait" role="status">{what}</p>;
function Doubt({ id, question, style, lang, who, sound, agreed, free, goOn }: How & { id: string; question: string; sound: RefObject<boolean>; agreed: number; free: boolean; goOn: () => void }) {
  const { now, trouble } = useLive<DoubtState>(`/api/doubts/${id}?style=${style}&lang=${lang}`, waits);
  const bad = trouble?.message ?? (now?.state === 'failed' ? now.note ?? 'No answer this time.' : undefined);
  const voice = useVoice('answer', id, { style, lang, ...(who ? { who } : {}) }, now?.state === 'ready', agreed, free, sound);
  const there = now?.state === 'ready' && !voice.wait;
  const box = useRef<HTMLElement>(null);
  // It is shown as soon as it is there. Whoever watches the lesson again meanwhile is left alone.
  useEffect(() => {
    if (there && !document.querySelector('.player[data-on]')) box.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [there]);
  return (
    <article className="doubt" ref={box}>
      <h3>{question}</h3>
      {now?.state === 'ready' && voice.wait ? <Looking what="Recording the voice" /> : now?.state === 'ready' ? (
        <>
          <Stage><Player key={voice.key} lesson={now.talk.lesson} time={now.talk.time} {...voice.sound} lang={lang} {...(who ? { who } : {})} title={question} keepSound={sound} top={<><div className="player__title"><b>{now.talk.title}</b></div>{voice.button}</>} /></Stage>
          {now.talk.beyond && <p className="doubt__from">A part of this comes from the AI. These docs do not explain it.</p>}
          {now.talk.sources.length > 0 && <p className="doubt__from">In the docs: {now.talk.sources.map((s) => (/^https?:/.test(s.url) ? <a key={s.url} href={s.url} target="_blank" rel="noreferrer">{bare(s.title)}</a> : <span key={s.url}>{bare(s.title)}</span>))}</p>}
          <button type="button" className="btn btn--small doubt__on" onClick={goOn}>Go on with the lesson</button>
        </>
      ) : bad ? <p role="status">{bad}</p> : now?.state === 'asked' ? <div className="doubt__app" role="status"><ByApp {...now} /></div> : <Looking />}
    </article>
  );
}
