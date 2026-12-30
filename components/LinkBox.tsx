'use client';
import { useRouter } from 'next/navigation';
import { useId, useState, type FormEvent } from 'react';
import { Rough, box } from './Rough';

/** The place for a docs link. It opens the classroom. */
export function LinkBox() {
  const id = useId();
  const router = useRouter();
  const [note, setNote] = useState('');
  const go = (e: FormEvent<HTMLFormElement>): void => {
    e.preventDefault();
    const text = String(new FormData(e.currentTarget).get('url') ?? '').trim();
    let host = '';
    try {
      host = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`).hostname;
    } catch {
      // Stays empty: not a link.
    }
    if (!host.includes('.')) return setNote('That needs to be a link, like expressjs.com');
    setNote('Opening it');
    router.push(`/learn?url=${encodeURIComponent(text)}`);
  };
  return (
    <form className="link" action="/learn" onSubmit={go} noValidate>
      <label className="sr" htmlFor={id}>Link to the docs</label>
      <div className="link__row">
        <Rough draw={box('#ffffff')} />
        <input suppressHydrationWarning id={id} name="url" type="text" inputMode="url" autoComplete="off" spellCheck={false} placeholder="doc.rust-lang.org/book" />
        <button className="btn" type="submit" suppressHydrationWarning>Teach me</button>
      </div>
      <p className="link__note" role="status">{note}</p>
    </form>
  );
}
