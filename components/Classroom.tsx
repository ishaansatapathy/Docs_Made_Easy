'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { styleOf, STYLE_IDS, type Lang, type Style, type Timing } from '@/lib/class/types';
import { tell, usePlace, type Place } from '@/lib/me';
import { call, note, saveNote, useLive, type Course, type CourseChapter, type CourseLesson, type DocsText as Text, type DocsVoice, type DoubtState, type TalkState, type Trouble, type Voice } from '@/lib/course';
import { signIn } from './Account';
import { chooseAi } from './AiKey';
import { Copy } from './Connect';
import { DocsText } from './DocsText';
import { Face, FullButton, PickLang, PickStyle, Player, Stage } from './Player';
import { useHome } from './Shell';
import { Sprite } from './Sprite';
import { askVoice, VoiceAsk, VoiceSwitch, type Piece } from './VoiceAsk';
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
interface How { style: Style; lang: Lang }

/** The style and the language: from the address, or as the person had them the last time. */
function useHow(): How {
  const params = useSearchParams();
  const usual = note<How>('how', { style: 'story', lang: 'en' });
  return { style: styleOf(params.get('style') ?? usual.style), lang: params.has('lang') ? (params.get('lang') === 'hi' ? 'hi' : 'en') : usual.lang };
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
  /** Our own voice costs nothing. Whoever turns it on hears every lesson, in all docs. */
  const [on, setOn] = useState(() => note('voice', false));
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
  const { style, lang } = useHow();
  const all = useMemo(() => course.chapters!.flatMap((c) => c.lessons.map((l, i): Now => ({ ...l, chapter: c, nr: i + 1 }))), [course]);
  const lesson = all.find((l) => l.id === (params.get('lesson') ?? note(`last ${course.id}`, ''))) ?? all.find((l) => l.kind !== 'aside') ?? all[0]!;
  const path = (l: string, s = style, g = lang): string => `/api/lessons/${l}/talk?style=${s}&lang=${g}`;

  const { now: talk, trouble, again } = useLive<TalkState>(path(lesson.id), waits);
  const { now: docs } = useLive<Text>(`/api/lessons/${lesson.id}`, () => false);
  const [refused, setRefused] = useState<{ path: string; trouble: Trouble }>();
  const [seen, setSeen] = useState(() => new Set(note<string[]>(`seen ${course.id}`, [])));
  const [over, setOver] = useState('');
  /** The lesson that was asked for. It is written at once if it does not exist yet. */
  const [asking, setAsking] = useState('');
  const ahead = useRef('');
  const sound = useRef(false);
  const jump = useRef<((step: number) => void) | null>(null);
  const next = all.slice(all.findIndex((l) => l.id === lesson.id) + 1).find((l) => l.kind !== 'aside');

  const go = (what: Partial<How & { lesson: string }>): void => {
    const to = { lesson: lesson.id, style, lang, ...what };
    setAsking(path(to.lesson, to.style, to.lang));
    saveNote('how', { style: to.style, lang: to.lang });
    saveNote(`last ${course.id}`, to.lesson);
    tell({ docs: [{ doc: course.id, lesson: to.lesson, style: to.style, lang: to.lang }] });
    window.history.pushState(null, '', `?${new URLSearchParams(to).toString()}`);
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

  const onSeen = (share: number): void => {
    if (share === 1) {
      setOver(path(lesson.id));
      if (!seen.has(lesson.id)) tell({ docs: [{ doc: course.id, seen: [lesson.id] }] });
      setSeen((was) => {
        const now = new Set(was).add(lesson.id);
        saveNote(`seen ${course.id}`, [...now]);
        return now;
      });
    }
    // The next lesson is written while this one is watched, and its voice recorded, so nobody waits. Writing takes longer than watching, so it begins with the second step. A voice costs credits and waits until it is likely.
    if (!share || !next || ahead.current === path(next.id)) return;
    const there = next.ready.includes(`${style}-${lang}`);
    if (there && share < 0.4) return;
    ahead.current = path(next.id);
    if (!there || agreed) call(there ? voiceOf(next.id, { style, lang }) : `${path(next.id)}&ahead=1`, { ai: true, ...(there && free ? { json: { most: 1 } } : {}) }).catch(() => undefined);
  };

  const wrong = refused?.path === path(lesson.id) ? refused.trouble : trouble;
  const ready = talk?.state === 'ready' ? talk.talk : undefined;
  const voice = useVoice('lesson', lesson.id, { style, lang }, !!ready, agreed, free, sound);
  const { piece } = voice;
  useEffect(() => show(piece), [piece, show]);
  const top = (
    <>
      <div className="player__title"><b>{bare(lesson.chapter.title)}</b><span>Lesson {lesson.nr} of {lesson.chapter.lessons.length}</span></div>
      <PickLang lang={lang} pick={(l) => go({ lang: l })} />
      {voice.button}
    </>
  );
  const list = <Chapters course={course} now={lesson} seen={seen} open={(l) => go({ lesson: l })} />;
  return (
    <div className="page page--lesson room">
      {slot && createPortal(<><h2 className="side__docs">{/^https?:/.test(course.url) ? <a href={course.url} target="_blank" rel="noreferrer" title="Open the original">{course.title}</a> : course.title}</h2>{list}</>, slot)}
      <div className="lesson__head">
        <h1>{bare(lesson.title)}</h1>
        {ask}
        <PickStyle from={STYLE_IDS} style={style} pick={(s) => go({ style: s })} />
      </div>
      <Stage>
        {ready && !voice.wait
          ? <Player key={`${path(lesson.id)} ${voice.key}`} lesson={ready.lesson} time={ready.time} {...voice.sound} lang={lang} title={ready.title} keepSound={sound} top={top} side={list} jump={jump} onSeen={onSeen} />
          : <Waiting style={style} top={top} side={list} {...(talk ? { talk } : {})} {...(wrong ? { wrong } : {})} asked={asking === path(lesson.id)} words={lesson.words} write={() => void write()} {...(ready && voice.wait ? { silent: voice.wait } : {})} />}
      </Stage>
      <div className="room__after">
        {ready?.talk.question ? <Think key={path(lesson.id)} {...ready.talk.question} /> : <span />}
        {next && <button type="button" className={`btn room__next ${over === path(lesson.id) ? 'is-now' : ''}`} onClick={() => go({ lesson: next.id })}>Next: {bare(next.title)}</button>}
      </div>
      <Doubts key={lesson.id} course={course} lesson={lesson} style={style} lang={lang} sound={sound} agreed={agreed} free={free} />
      <section className="room__docs">
        <div className="room__docshead">
          <h2>What the docs say</h2>
          <p>Word for word. {ready ? 'The numbers are the steps that teach it.' : `This lesson covers ${lesson.words} words.`} {docs && /^https?:/.test(docs.url) && <a href={docs.url} target="_blank" rel="noreferrer">Open the original</a>}</p>
          <p className="room__held">{course.held!.toLocaleString('en')} of {course.blocks!.toLocaleString('en')} pieces of these docs are in a lesson.{course.failed ? ` ${course.failed === 1 ? 'One page' : `${course.failed} pages`} could not be read.` : ''}</p>
        </div>
        {docs && <DocsText docs={docs} {...(ready ? { taught: ready.pieces } : {})} jump={(s) => { document.querySelector('.room .player')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); jump.current?.(s); }} />}
      </section>
    </div>
  );
}

const voiceOf = (id: string, { style, lang }: How): string => `/api/lessons/${id}/voice?style=${style}&lang=${lang}`;
/**
 * The recorded voice of a lesson. If somebody has agreed to a voice for these docs, or for this lesson alone, it is recorded by itself.
 * wait: the lesson waits for it. Calling it starts the lesson in silence. sound: for the player.
 */
function useVoice(what: Piece['what'], id: string, { style, lang }: How, on: boolean, agreed: number, free: boolean, sound: RefObject<boolean>): { piece: Piece; key: string; wait?: () => void; sound?: { audio: string; time: Timing[] }; button?: ReactNode } {
  // The number is only there to ask again when somebody has agreed.
  const own = voiceOf(id, { style, lang });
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
      again(await call<Voice>(path, { ai: true, ...(most ? { json: { most } } : {}) }));
      sound.current = true;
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
  if (now?.state === 'ready' && !quiet) return { piece, key: now.audio, sound: { audio: now.audio, time: now.time } };
  if (now?.state === 'ready') return { piece, key: '', button: <button type="button" className="player__sound" onClick={() => { sound.current = true; setSilent(''); }}>Play it with the voice</button> };
  if (now?.state === 'recording' || next) return { piece, key: '', ...(quiet ? {} : { wait: () => setSilent(path) }), button: <span className="player__sound is-on" role="status">Recording the voice</span> };
  // The yes is noted, and the voice comes as soon as the lesson is written.
  if (!on) return { piece, key: '', ...(most ? { button: <span className="player__sound is-on">With a voice</span> } : {}) };
  // For a moment nobody knows whether there is a voice. Whoever wants one waits for the answer.
  if (!now && !trouble) return { piece, key: '', ...(agreed || most ? { wait: () => setSilent(path) } : {}) };
  if (now?.state !== 'none') return { piece, key: '' };
  const add = (): void => (now.cost ? askVoice(piece) : piece.yes(1));
  // Without a yes, or with one that was too small, the question comes again. Everything else is only tried once more.
  return { piece, key: '', button: why && no?.kind !== 'price' && (now.may || most) ? <button type="button" className="player__sound" onClick={() => void (no?.kind === 'key' ? chooseAi() : record())}>{why} {no?.kind === 'key' ? 'Choose an AI' : 'Try again'}</button> : <button type="button" className="player__sound" onClick={add}>{no?.kind === 'price' ? `${why} Ask again` : now.cost ? `Add a voice, ${now.cost.toLocaleString('en')} credits` : 'Add a voice'}</button> };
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
function ByApp({ app, step, listens }: { app: string; step: 'open' | 'taken' | 'fixing'; listens: boolean }) {
  const name = nameFor(app);
  const door = doorTo(app);
  if (step !== 'open' || listens) return (
    <>
      <p className="wait__title">{step === 'fixing' ? 'Checking it against the docs' : `${name[0]!.toUpperCase()}${name.slice(1)} is ${step === 'open' ? 'about to write it' : 'writing it'}`}</p>
      <ol><li className="wait__now" /></ol>
      <p className="wait__small">It opens here by itself. This takes a minute or two.</p>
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
function Waiting({ style, top, side, talk, wrong, asked, words, write, silent }: { style: Style; top: ReactNode; side: ReactNode; talk?: TalkState; wrong?: Trouble; asked: boolean; words: number; write: () => void; /** The lesson is written and only its voice is missing. This starts it without. */ silent?: () => void }) {
  const bad = asked ? undefined : wrong?.message ?? (talk?.state === 'failed' ? talk.note ?? 'The lesson could not be written.' : undefined);
  const way = WAYS_ON[wrong?.kind ?? ''];
  const busy = !bad && (talk?.state === 'writing' || (asked && talk?.state !== 'asked'));
  return (
    <div className="player player--wait">
      <header className="player__top">{top}</header>
      <aside className="player__side">{side}<Face style={style} /></aside>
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
            <p className="wait__title">{talk?.state === 'writing' && talk.doing === 'correcting' ? 'Checking it against the docs' : 'Preparing the board'}</p>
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
      <div className="player__bar"><p className="player__say">{bad || talk?.state === 'asked' ? '' : silent ? 'The voice is recorded once. The next time this lesson starts right away.' : busy ? `Reading ${words} words of the docs and planning what to draw. The first time takes a moment, after that it is saved.` : `${words} words of docs become a lesson of about a minute.`}</p></div>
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
function Doubts({ course, lesson, style, lang, sound, agreed, free }: How & { course: Course; lesson: Now; sound: RefObject<boolean>; agreed: number; free: boolean }) {
  const place = `asked ${lesson.id}`;
  const [asked, setAsked] = useState<Asked[]>(() => note<Asked[]>(place, []).map((a, i) => ({ ...a, nr: -i, old: true })));
  const [trouble, setTrouble] = useState<Trouble>();
  const way = WAYS_ON[trouble?.kind ?? ''];
  const count = useRef(0);
  const ask = async (e: FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault();
    const form = e.currentTarget;
    const question = String(new FormData(form).get('question') ?? '').trim();
    if (question.length < 2) return;
    const nr = ++count.current;
    setTrouble(undefined);
    setAsked((was) => [{ nr, question, style, lang }, ...was]);
    form.reset();
    try {
      const { id } = await call<{ id: string }>(`/api/docs/${course.id}/ask`, { json: { lesson: lesson.id, question, style, lang }, ai: true });
      setAsked((was) => was.map((a) => (a.nr === nr ? { ...a, id } : a)));
      // The answers are saved. This browser and the account remember which ones belong to the lesson.
      tell({ asked: [{ id, lesson: lesson.id, question, style, lang }] });
      saveNote(place, [{ id, question, style, lang }, ...note<object[]>(place, [])].slice(0, 12));
    } catch (x) {
      // The question is not lost: it stands in the field again.
      setAsked((was) => was.filter((a) => a.nr !== nr));
      const field = form.elements.namedItem('question');
      if (field instanceof HTMLInputElement) field.value ||= question;
      setTrouble(x as Trouble);
    }
  };
  return (
    <section className="doubts">
      <h2>Something unclear? Ask.</h2>
      <form className="ask" onSubmit={(e) => void ask(e)}>
        <div>
          <input name="question" type="text" maxLength={400} autoComplete="off" aria-label="Your question about this lesson" placeholder="What happens if I leave this out?" />
          <button className="btn" type="submit">Ask</button>
        </div>
        <p role="status">{trouble ? <>{trouble.message} {way && <button type="button" className="textlink" onClick={way.go}>{way.name}</button>}</> : 'The answer comes from these docs, on the board.'}</p>
      </form>
      {asked.map(({ id, old, ...a }) => old ? <button key={a.nr} type="button" className="doubt__old" onClick={() => setAsked((was) => was.map((x) => (x.nr === a.nr ? { ...x, old: false } : x)))}>{a.question}</button>
        : id ? <Doubt key={a.nr} {...a} id={id} sound={sound} agreed={agreed} free={free} /> : <article key={a.nr} className="doubt"><h3>{a.question}</h3><Looking /></article>)}
    </section>
  );
}
const Looking = ({ what = 'Looking it up in the docs' }: { what?: string }) => <p className="doubt__wait" role="status">{what}</p>;
function Doubt({ id, question, style, lang, sound, agreed, free }: How & { id: string; question: string; sound: RefObject<boolean>; agreed: number; free: boolean }) {
  const { now, trouble } = useLive<DoubtState>(`/api/doubts/${id}?style=${style}&lang=${lang}`, waits);
  const bad = trouble?.message ?? (now?.state === 'failed' ? now.note ?? 'No answer this time.' : undefined);
  const voice = useVoice('answer', id, { style, lang }, now?.state === 'ready', agreed, free, sound);
  return (
    <article className="doubt">
      <h3>{question}</h3>
      {now?.state === 'ready' && voice.wait ? <Looking what="Recording the voice" /> : now?.state === 'ready' ? (
        <>
          <Stage><Player key={voice.key} lesson={now.talk.lesson} time={now.talk.time} {...voice.sound} lang={lang} title={question} keepSound={sound} top={<><div className="player__title"><b>{now.talk.title}</b></div>{voice.button}</>} /></Stage>
          {now.talk.sources.length > 0 && <p className="doubt__from">In the docs: {now.talk.sources.map((s) => (/^https?:/.test(s.url) ? <a key={s.url} href={s.url} target="_blank" rel="noreferrer">{bare(s.title)}</a> : <span key={s.url}>{bare(s.title)}</span>))}</p>}
        </>
      ) : bad ? <p role="status">{bad}</p> : now?.state === 'asked' ? <div className="doubt__app" role="status"><ByApp {...now} /></div> : <Looking />}
    </article>
  );
}
