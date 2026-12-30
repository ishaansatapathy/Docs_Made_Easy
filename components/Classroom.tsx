'use client';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import type { Lang, Style, Timing } from '@/lib/class/types';
import { tell, usePlace } from '@/lib/me';
import { call, note, saveNote, useLive, type Course, type CourseChapter, type CourseLesson, type DocsText as Text, type DocsVoice, type DoubtState, type TalkState, type Trouble, type Voice } from '@/lib/course';
import { Account } from './Account';
import { AiKey, chooseAi } from './AiKey';
import { DocsText } from './DocsText';
import { LinkBox } from './LinkBox';
import { Face, FullButton, PickLang, PickStyle, Player, Stage } from './Player';
import { Rough, box } from './Rough';
import { Sprite } from './Sprite';
import { askVoice, VoiceAsk } from './VoiceAsk';

/** Titles come from the docs, where code stands in `marks`. */
const bare = (title: string): string => title.replace(/`/g, '');
interface Now extends CourseLesson { chapter: CourseChapter; nr: number }
interface How { style: Style; lang: Lang }

/** The style and the language: from the address, or as the person had them the last time. */
function useHow(): How {
  const params = useSearchParams();
  const usual = note<How>('how', { style: 'story', lang: 'en' });
  return { style: params.has('style') ? (params.get('style') === 'problem' ? 'problem' : 'story') : usual.style, lang: params.has('lang') ? (params.get('lang') === 'hi' ? 'hi' : 'en') : usual.lang };
}

/** Docs as a course: on the left the lessons, on the board the lesson itself, below it the docs word for word. */
export function Classroom({ id }: { id: string }) {
  const { now: course, trouble } = useLive<Course>(`/api/docs/${id}`, (c) => c.state === 'reading');
  const there = usePlace(id, course?.state === 'ready');
  const { style, lang } = useHow();
  const voicePath = `/api/docs/${id}/voice?style=${style}&lang=${lang}`;
  const { now, again } = useLive<DocsVoice>(course?.state === 'ready' ? voicePath : undefined, () => false);
  // The last answer stays while the one for another style is on its way.
  const [last, setLast] = useState<DocsVoice>();
  useEffect(() => {
    if (now) setLast(now);
  }, [now]);
  const price = now ?? last;
  return (
    <>
      <header className="nav">
        <a className="nav__brand" href="/">Docs Made Easy</a>
        {course && <a className="nav__docs" {...(/^https?:/.test(course.url) ? { href: course.url, target: '_blank', rel: 'noreferrer' } : {})}>{course.title}</a>}
        {course && price && price.state !== 'off' && <VoiceAsk course={course} price={price} agree={async (most) => again(await call<DocsVoice>(voicePath, { json: { most } }))} look={again} />}
        <AiKey />
        <Account />
      </header>
      <main id="main" className="room">
        {course?.state === 'ready' ? there && <Lessons course={course} agreed={price && price.state !== 'off' ? price.agreed : 0} />
          : trouble || course?.state === 'failed' || course?.state === 'stopped' ? <Lost why={trouble?.message ?? course?.note ?? 'The reading stopped in the middle. Give us the link once more.'} />
            : course && <Reading course={course} />}
      </main>
    </>
  );
}

function Lost({ why }: { why: string }) {
  return (
    <div className="wrap room__state">
      <Sprite name="dev-confused" play={[0, 1, 2, 3, 4, 5, 6, 7]} fps={6} className="room__figure" eager />
      <div>
        <h1 className="display">That did not work.</h1>
        <p className="lede">{why}</p>
        <LinkBox />
      </div>
    </div>
  );
}
export function Reading({ course }: { course?: Course }) {
  const many = course && course.total > 1;
  return (
    <div className="wrap room__state" role="status">
      <Sprite name="student-read" play={[0, 0, 1, 2, 3, 4, 5, 5]} fps={8} className="room__figure" eager />
      <div>
        <h1 className="display">Reading the docs</h1>
        <p className="lede">{many ? `${course.done} of ${course.total} pages. Every one of them, so nothing is missing later.` : 'Looking for the table of contents.'}</p>
        <div className="room__bar"><i style={{ scale: `${course?.total ? Math.max(0.02, course.done / course.total) : 0.02} 1` }} /></div>
      </div>
    </div>
  );
}

function Lessons({ course, agreed }: { course: Course; agreed: number }) {
  const params = useSearchParams();
  const { style, lang } = useHow();
  const all = useMemo(() => course.chapters!.flatMap((c) => c.lessons.map((l, i): Now => ({ ...l, chapter: c, nr: i + 1 }))), [course]);
  const lesson = all.find((l) => l.id === (params.get('lesson') ?? note(`last ${course.id}`, ''))) ?? all.find((l) => l.kind !== 'aside') ?? all[0]!;
  const path = (l: string, s = style, g = lang): string => `/api/lessons/${l}/talk?style=${s}&lang=${g}`;

  const { now: talk, trouble, again } = useLive<TalkState>(path(lesson.id), (t) => t.state === 'writing');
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
    if (agreed) sound.current = true;
  }, [agreed]);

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
    // The next lesson is written while this one is watched, and its voice recorded, so nobody waits.
    if (share < 0.4 || !next || ahead.current === path(next.id)) return;
    ahead.current = path(next.id);
    const there = next.ready.includes(`${style}-${lang}`);
    if (!there || agreed) call(there ? voiceOf(next.id, { style, lang }) : `${path(next.id)}&ahead=1`, { ai: true }).catch(() => undefined);
  };

  const wrong = refused?.path === path(lesson.id) ? refused.trouble : trouble;
  const ready = talk?.state === 'ready' ? talk.talk : undefined;
  const voice = useVoice(lesson.id, { style, lang }, !!ready, agreed, sound);
  const top = (
    <>
      <div className="player__title"><b>{bare(lesson.chapter.title)}</b><span>Lesson {lesson.nr} of {lesson.chapter.lessons.length}</span></div>
      <PickLang lang={lang} pick={(l) => go({ lang: l })} />
      {voice.button}
    </>
  );
  const list = <Chapters course={course} now={lesson} seen={seen} open={(l) => go({ lesson: l })} />;
  return (
    <div className="wrap">
      <div className="class__head room__head">
        <h1 className="display">{bare(lesson.title)}</h1>
        <PickStyle style={style} pick={(s) => go({ style: s })} />
      </div>
      <Stage>
        {ready && !voice.wait
          ? <Player key={`${path(lesson.id)} ${voice.key}`} lesson={ready.lesson} time={ready.time} {...voice.sound} lang={lang} title={ready.title} keepSound={sound} top={top} side={list} jump={jump} onSeen={onSeen} />
          : <Waiting style={style} top={top} side={list} {...(talk ? { talk } : {})} {...(wrong ? { wrong } : {})} asked={asking === path(lesson.id)} words={lesson.words} write={() => void write()} {...(ready && voice.wait ? { silent: voice.wait } : {})} />}
      </Stage>
      <details className="room__lessons"><summary>All lessons</summary>{list}</details>
      <div className="room__after">
        {ready?.talk.question ? <Think key={path(lesson.id)} {...ready.talk.question} /> : <span />}
        {next && <button type="button" className={`btn room__next ${over === path(lesson.id) ? 'is-now' : ''}`} onClick={() => go({ lesson: next.id })}>Next: {bare(next.title)}</button>}
      </div>
      <Doubts key={lesson.id} course={course} lesson={lesson} style={style} lang={lang} sound={sound} agreed={agreed} />
      <section className="room__docs">
        <div className="room__docshead">
          <h2 className="display">What the docs say</h2>
          <p className="lede">Word for word. {ready ? 'The numbers are the steps that teach it.' : `This lesson covers ${lesson.words} words.`} {docs && /^https?:/.test(docs.url) && <a href={docs.url} target="_blank" rel="noreferrer">Open the original</a>}</p>
          <p className="room__held">{course.held!.toLocaleString('en')} of {course.blocks!.toLocaleString('en')} pieces of these docs are in a lesson.{course.failed ? ` ${course.failed === 1 ? 'One page' : `${course.failed} pages`} could not be read.` : ''}</p>
        </div>
        {docs && <DocsText docs={docs} {...(ready ? { taught: ready.pieces } : {})} jump={(s) => { document.querySelector('.room .player')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); jump.current?.(s); }} />}
      </section>
    </div>
  );
}

const voiceOf = (id: string, { style, lang }: How): string => `/api/lessons/${id}/voice?style=${style}&lang=${lang}`;
/**
 * The recorded voice of a lesson. If somebody has agreed to a voice for these docs, it is recorded by itself.
 * wait: the lesson waits for it. Calling it starts the lesson in silence. sound: for the player.
 */
function useVoice(id: string, how: How, on: boolean, agreed: number, sound: RefObject<boolean>): { key: string; wait?: () => void; sound?: { audio: string; time: Timing[] }; button?: ReactNode } {
  // The number is only there to ask again when somebody has agreed.
  const path = `${voiceOf(id, how)}&agreed=${agreed}`;
  const { now, trouble, again } = useLive<Voice>(on ? path : undefined, (v) => v.state === 'recording');
  const [refused, setRefused] = useState<{ path: string; why: string }>();
  const [silent, setSilent] = useState('');
  const tried = useRef('');
  const record = async (): Promise<void> => {
    setRefused(undefined);
    try {
      again(await call<Voice>(path, { ai: true }));
      sound.current = true;
    } catch (e) {
      setRefused({ path, why: (e as Trouble).message });
    }
  };
  const why = refused?.path === path ? refused.why : now?.state === 'none' ? now.note : undefined;
  const next = now?.state === 'none' && now.may && !why;
  useEffect(() => {
    if (!next || tried.current === path) return;
    tried.current = path;
    void record();
    // Once for every lesson. What went wrong is tried again with a click.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [next, path]);

  const quiet = silent === path;
  if (now?.state === 'ready' && !quiet) return { key: now.audio, sound: { audio: now.audio, time: now.time } };
  if (now?.state === 'ready') return { key: '', button: <button type="button" className="player__sound" onClick={() => { sound.current = true; setSilent(''); }}>Play it with the voice</button> };
  if (now?.state === 'recording' || next) return { key: '', ...(quiet ? {} : { wait: () => setSilent(path) }), button: <span className="player__sound is-on" role="status">Recording the voice</span> };
  // For a moment nobody knows whether there is a voice. Whoever wants one waits for the answer.
  if (!now && !trouble) return { key: '', ...(agreed && on ? { wait: () => setSilent(path) } : {}) };
  if (now?.state !== 'none') return { key: '' };
  return { key: '', button: why ? <button type="button" className="player__sound" onClick={() => void record()}>{why} Try again</button> : <button type="button" className="player__sound" onClick={() => askVoice(true)}>Add a voice</button> };
}

/** The lessons of a chapter, or all chapters. */
function Chapters({ course, now, seen, open }: { course: Course; now: Now; seen: Set<string>; open: (lesson: string) => void }) {
  const [shown, setShown] = useState<{ of: number; chapter?: number }>({ of: now.chapter.nr, chapter: now.chapter.nr });
  // It goes along when the next lesson is in another chapter.
  const chapter = course.chapters!.find((c) => c.nr === (shown.of === now.chapter.nr ? shown.chapter : now.chapter.nr));
  const show = (nr?: number): void => setShown({ of: now.chapter.nr, ...(nr ? { chapter: nr } : {}) });
  const room = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const el = room.current?.querySelector<HTMLElement>('[aria-current]');
    if (el && room.current && el.offsetTop + el.offsetHeight > room.current.clientHeight) room.current.scrollTop = el.offsetTop - room.current.clientHeight / 3;
  }, [now.id, chapter?.nr]);
  const row = (key: string | number, mark: ReactNode, title: string, on: boolean, click: () => void, more?: string, soft = false) => (
    <li key={key} aria-current={on ? 'true' : undefined} className={soft ? 'is-soft' : undefined}><button type="button" onClick={click}><i>{mark}</i><span>{bare(title)}</span>{more && <small>{more}</small>}</button></li>
  );
  return (
    <nav className="course" aria-label="Lessons">
      {chapter ? <button type="button" className="course__up" onClick={() => show()}>All {course.chapters!.length} chapters</button> : <p className="course__up">Chapters</p>}
      {chapter && <h2>{bare(chapter.title)}</h2>}
      <ol ref={room}>
        {chapter ? chapter.lessons.map((l, i) => row(l.id, seen.has(l.id) ? '✓' : i + 1, l.title, l.id === now.id, () => open(l.id), undefined, l.kind === 'aside'))
          : course.chapters!.map((c) => row(c.nr, c.nr, c.title, c.nr === now.chapter.nr, () => show(c.nr), `${c.lessons.filter((l) => seen.has(l.id)).length}/${c.lessons.length}`))}
      </ol>
    </nav>
  );
}

/** The empty board: before a lesson is written, and while it is. */
function Waiting({ style, top, side, talk, wrong, asked, words, write, silent }: { style: Style; top: ReactNode; side: ReactNode; talk?: TalkState; wrong?: Trouble; asked: boolean; words: number; write: () => void; /** The lesson is written and only its voice is missing. This starts it without. */ silent?: () => void }) {
  const bad = asked ? undefined : wrong?.message ?? (talk?.state === 'failed' ? talk.note ?? 'The lesson could not be written.' : undefined);
  const busy = !bad && (talk?.state === 'writing' || asked);
  return (
    <div className="player player--wait">
      <header className="player__top">{top}</header>
      <aside className="player__side">{side}<Face style={style} /></aside>
      <div className="player__svg wait" role="status">
        {bad ? (
          <>
            <p className="wait__title">{bad}</p>
            <button type="button" className="btn btn--sun" onClick={wrong?.kind === 'key' ? chooseAi : write}>{wrong?.kind === 'key' ? 'Choose an AI' : 'Try again'}</button>
          </>
        ) : silent && talk?.state === 'ready' ? (
          <>
            <p className="wait__title">Recording the voice</p>
            <ol>{talk.talk.lesson.steps.map((s, i) => <li key={`${i} ${s.name}`}>{s.name}</li>)}<li className="wait__now" /></ol>
            <button type="button" className="btn btn--small btn--plain" onClick={silent}>Start without it</button>
          </>
        ) : busy ? (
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
      <div className="player__bar"><p className="player__say">{bad ? '' : silent ? 'The voice is recorded once. The next time this lesson starts right away.' : busy ? `Reading ${words} words of the docs and planning what to draw. The first time takes a moment, after that it is saved.` : `${words} words of docs become a lesson of about a minute.`}</p></div>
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
function Doubts({ course, lesson, style, lang, sound, agreed }: How & { course: Course; lesson: Now; sound: RefObject<boolean>; agreed: number }) {
  const place = `asked ${lesson.id}`;
  const [asked, setAsked] = useState<Asked[]>(() => note<Asked[]>(place, []).map((a, i) => ({ ...a, nr: -i, old: true })));
  const [trouble, setTrouble] = useState<Trouble>();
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
      <h2 className="display">Something unclear? Ask.</h2>
      <form className="link" onSubmit={(e) => void ask(e)}>
        <div className="link__row">
          <Rough draw={box('#ffffff')} />
          <input name="question" type="text" maxLength={400} autoComplete="off" aria-label="Your question about this lesson" placeholder="What happens if I leave this out?" />
          <button className="btn" type="submit">Ask</button>
        </div>
        <p className="link__note" role="status">{trouble ? <>{trouble.message} {trouble.kind === 'key' && <button type="button" className="textlink" onClick={chooseAi}>Choose an AI</button>}</> : 'The answer comes from these docs, on the board.'}</p>
      </form>
      {asked.map(({ id, old, ...a }) => old ? <button key={a.nr} type="button" className="doubt__old" onClick={() => setAsked((was) => was.map((x) => (x.nr === a.nr ? { ...x, old: false } : x)))}>{a.question}</button>
        : id ? <Doubt key={a.nr} {...a} id={id} sound={sound} agreed={agreed} /> : <article key={a.nr} className="doubt"><h3>{a.question}</h3><Looking /></article>)}
    </section>
  );
}
const Looking = ({ what = 'Looking it up in the docs' }: { what?: string }) => <p className="doubt__wait" role="status">{what}</p>;
function Doubt({ id, question, style, lang, sound, agreed }: How & { id: string; question: string; sound: RefObject<boolean>; agreed: number }) {
  const { now, trouble } = useLive<DoubtState>(`/api/doubts/${id}?style=${style}&lang=${lang}`, (d) => d.state === 'writing');
  const bad = trouble?.message ?? (now?.state === 'failed' ? now.note ?? 'No answer this time.' : undefined);
  const voice = useVoice(id, { style, lang }, now?.state === 'ready', agreed, sound);
  return (
    <article className="doubt">
      <h3>{question}</h3>
      {now?.state === 'ready' && voice.wait ? <Looking what="Recording the voice" /> : now?.state === 'ready' ? (
        <>
          <Stage><Player key={voice.key} lesson={now.talk.lesson} time={now.talk.time} {...voice.sound} lang={lang} title={question} keepSound={sound} top={<><div className="player__title"><b>{now.talk.title}</b></div>{voice.button}</>} /></Stage>
          {now.talk.sources.length > 0 && <p className="doubt__from">In the docs: {now.talk.sources.map((s) => (/^https?:/.test(s.url) ? <a key={s.url} href={s.url} target="_blank" rel="noreferrer">{bare(s.title)}</a> : <span key={s.url}>{bare(s.title)}</span>))}</p>}
        </>
      ) : bad ? <p role="status">{bad}</p> : <Looking />}
    </article>
  );
}
