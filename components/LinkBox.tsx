'use client';
import { useId, useState, type FormEvent } from 'react';
import { openLesson } from './Board';
import { Rough, box } from './Rough';

/** The place for a docs link. Lessons are not made here yet, so it says so and shows the sample lesson. */
export function LinkBox() {
  const id = useId();
  const [note, setNote] = useState('');
  const go = (e: FormEvent<HTMLFormElement>): void => {
    e.preventDefault();
    const text = String(new FormData(e.currentTarget).get('link') ?? '').trim();
    let host = '';
    try {
      host = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`).hostname;
    } catch {
      // Stays empty: not a link.
    }
    if (!host.includes('.')) return setNote('That needs to be a link, like expressjs.com');
    const doc = /rust/i.test(text) ? 'rust' : /langchain|\brag\b/i.test(text) ? 'rag' : undefined;
    setNote(doc ? 'This is a demo. Its first chapter is ready, here it is.' : `This is a demo, so ${host} can’t be taught yet. Here is a sample lesson.`);
    if (doc) openLesson({ doc });
    document.querySelector<HTMLAnchorElement>('.nav a[href="#demo"]')?.click();
  };
  return (
    <form className="link" onSubmit={go} noValidate>
      <label className="sr" htmlFor={id}>Link to the docs</label>
      <div className="link__row">
        <Rough draw={box('#ffffff')} />
        <input suppressHydrationWarning id={id} name="link" type="text" inputMode="url" autoComplete="off" spellCheck={false} placeholder="doc.rust-lang.org/book" />
        <button className="btn" type="submit" suppressHydrationWarning>Teach me</button>
      </div>
      <p className="link__note" role="status">{note}</p>
    </form>
  );
}
