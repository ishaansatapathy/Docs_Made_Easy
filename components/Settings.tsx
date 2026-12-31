'use client';
import Link from 'next/link';
import { useState } from 'react';
import type { Trouble } from '@/lib/course';
import { FREE } from '@/lib/plans';
import { signIn } from './Account';
import { leave, useHome } from './Shell';

/** The account of the person: who they are, their docs, and the way out. */
export function Settings() {
  const { me } = useHome();
  const { person, room } = me;
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');
  const end = (path: string, method: 'POST' | 'DELETE'): void => {
    setBusy(true);
    leave(path, method).catch((e: unknown) => {
      setWhy((e as Trouble).message);
      setBusy(false);
    });
  };
  if (!person) return <div className="page page--slim"><h1>Account</h1><p>You are not signed in. <button type="button" className="textlink" onClick={signIn}>Sign in</button></p></div>;
  return (
    <div className="page page--slim">
      <h1>Account</h1>
      <section className="card">
        <h2>{person.name}</h2>
        {person.email && <p>{person.email}</p>}
        <div className="card__end"><button type="button" className="btn btn--small btn--plain" disabled={busy} onClick={() => end('/api/auth/out', 'POST')}>Sign out</button></div>
      </section>
      {room && (
        <section className="card">
          <h2>{room.used} of {room.total} docs in use</h2>
          <span className="meter"><i style={{ scale: `${room.total ? Math.min(1, room.used / room.total) : 0} 1` }} /></span>
          <p>Docs count when the first new lesson from them is written for you. Lessons that are there already are free.</p>
          <div className="card__end"><Link className="btn btn--small" href="/pricing">Get more docs</Link></div>
        </section>
      )}
      <section className="card">
        <h2>Delete your account</h2>
        {leaving ? (
          <>
            <p>Your history, your questions and your files are deleted{room && room.total > FREE ? ', and the docs you bought are gone too' : ''}. We cannot bring them back.</p>
            <div className="card__end">
              <button type="button" className="btn btn--small" onClick={() => setLeaving(false)}>Keep it</button>
              <button type="button" className="btn btn--small btn--plain" disabled={busy} onClick={() => end('/api/me', 'DELETE')}>Delete it</button>
            </div>
          </>
        ) : <p>Everything in it goes with it. <button type="button" className="textlink" onClick={() => setLeaving(true)}>Delete account</button></p>}
        <p role="status">{why}</p>
      </section>
      <p className="page__foot"><Link href="/privacy">What we keep</Link><Link href="/terms">Terms</Link><Link href="/refunds">Refunds</Link><a href="/">Front page</a></p>
    </div>
  );
}
