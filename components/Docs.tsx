'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { styleOf, type Lang, type Style } from '@/lib/class/types';
import { call, note, saveNote, type Trouble } from '@/lib/course';
import type { Doc } from '@/lib/me';
import { speakerOf, type Speaker } from '@/lib/speakers';
import { PickLang } from './Player';
import { useHome } from './Shell';
import { PickVoice } from './Voices';

export interface Known { id: string; title: string; host: string; pages: number }
const DAY = 86_400_000;
/** "Today", "Yesterday" or the date. */
function when(at: number): string {
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / DAY);
  return days < 1 ? 'Today' : days === 1 ? 'Yesterday' : new Date(at).toLocaleDateString('en', { day: 'numeric', month: 'short', ...(days > 300 ? { year: 'numeric' } : {}) });
}

/** The first page after signing in: add docs, and go on with the ones that are there. link: from the front page, it is opened at once. known: docs that are read already. */
export function Docs({ link, known }: { link?: string; known: Known[] }) {
  const { me, docs } = useHome();
  const router = useRouter();
  const [busy, setBusy] = useState(!!link);
  const [why, setWhy] = useState('');
  const [how, setHow] = useState<{ style: Style; lang: Lang; who?: Speaker }>({ style: 'story', lang: 'en' });
  /** Whoever chooses a teacher here gets this one, also in docs that they had with another one before. */
  const [chosen, setChosen] = useState('');
  const others = known.filter((d) => !docs.some((m) => m.doc === d.id));

  useEffect(() => {
    const was = note<{ style?: string; lang?: string; who?: string }>('how', {});
    setHow({ style: styleOf(was.style), lang: was.lang === 'hi' ? 'hi' : 'en', who: speakerOf(was.who) });
  }, []);
  const choose = (what: Partial<typeof how>): void => {
    const now = { ...how, ...what };
    setHow(now);
    saveNote('how', now);
    setChosen(`?${new URLSearchParams(now).toString()}`);
  };
  const send = async (what: { json: { link: string } } | { file: File }): Promise<void> => {
    setBusy(true);
    setWhy('');
    try {
      router.push(`/learn/${(await call<{ id: string }>('/api/docs', what)).id}${chosen}`);
    } catch (e) {
      setWhy((e as Trouble).message);
      setBusy(false);
    }
  };
  useEffect(() => {
    if (link) void send({ json: { link } });
    // Once for every link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [link]);
  const add = (e: FormEvent<HTMLFormElement>): void => {
    e.preventDefault();
    const text = String(new FormData(e.currentTarget).get('url') ?? '').trim();
    if (!/^(https?:\/\/)?[^\s/]+\.[^\s/]+/i.test(text)) return setWhy('That needs to be a link, like expressjs.com');
    void send({ json: { link: text } });
  };

  return (
    <div className="page">
      <h1>{docs.length || !me.person ? (me.person ? 'Your docs' : 'What do you want to learn?') : `Hi ${me.person.name.split(' ')[0]}, what do you want to learn?`}</h1>
      <section className="add" aria-label="Add docs">
        <form onSubmit={add} noValidate>
          <input name="url" type="text" inputMode="url" autoComplete="off" spellCheck={false} aria-label="Link to the docs" placeholder="Paste a link to any docs, a repository or a PDF" defaultValue={link} />
          <button type="submit" className="btn" disabled={busy}>{busy ? 'Opening it' : 'Teach me'}</button>
        </form>
        <p role="status">{why || (busy ? 'We look for the table of contents. This takes a few seconds.' : <label className="add__file">or <span>upload a file</span><input type="file" suppressHydrationWarning accept=".pdf,.md,.mdx,.txt,.html,.htm" onChange={(e) => { const file = e.target.files?.[0]; if (file) void send({ file }); }} /></label>)}</p>
      </section>
      <section className="taught">
        <h2>Your teacher</h2>
        <div><PickVoice {...how} pick={(style, lang, who) => choose({ style, lang, ...(who ? { who } : {}) })} /><PickLang lang={how.lang} pick={(lang) => choose({ lang })} /></div>
      </section>
      {docs.length > 0 && (
        <table className="shelf-table">
          <thead><tr><th scope="col">Docs</th><th scope="col">Progress</th><th scope="col">Last opened</th><th><span className="sr">Remove</span></th></tr></thead>
          <tbody>{docs.map((d) => <Row key={d.doc} d={d} how={chosen} />)}</tbody>
        </table>
      )}
      {others.length > 0 && (
        <section className="known">
          <h2>Read already</h2>
          <p>These open at once.</p>
          <ul>{others.map((d) => <li key={d.id}><Link href={`/learn/${d.id}${chosen}`}><b>{d.title}</b><span>{d.host}</span></Link></li>)}</ul>
        </section>
      )}
    </div>
  );
}

function Row({ d, how }: { d: Doc; how: string }) {
  const { forget } = useHome();
  const [sure, setSure] = useState(false);
  const all = d.lessons ? d.seen / d.lessons : 0;
  return (
    <tr>
      <td><Link href={`/learn/${d.doc}${how}`}>{d.title}</Link><small>{d.host}</small></td>
      {sure ? (
        <td colSpan={3} className="shelf-table__sure"><span>Remove it, with your progress in it?</span><button type="button" className="textlink" onClick={() => forget(d)}>Remove</button><button type="button" className="textlink" onClick={() => setSure(false)}>Keep</button></td>
      ) : (
        <>
          <td><span className="meter"><i style={{ scale: `${all} 1` }} /></span><small>{d.seen} of {d.lessons} lessons</small></td>
          <td suppressHydrationWarning>{when(d.opened)}</td>
          <td><button type="button" className="shelf-table__x" aria-label={`Remove ${d.title} from your docs`} title="Remove" onClick={() => setSure(true)}>×</button></td>
        </>
      )}
    </tr>
  );
}
