'use client';
import { useState } from 'react';
import type { Ask } from '@/engine/passes';
import { call, type Trouble } from '@/lib/course';
import { useMe } from '@/lib/me';
import { Google } from './Account';

/** An app asks whether it may make lessons for this person. Only a click here says yes. */
export function Allow({ ask, app }: { ask: Ask; app: { name: string; host: string; local: boolean } }) {
  const me = useMe();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const answer = async (yes: boolean): Promise<void> => {
    setBusy(true);
    try {
      window.location.assign((await call<{ to: string }>('/api/connect', { json: { yes, ask } })).to);
    } catch (e) {
      setNote((e as Trouble).message);
      setBusy(false);
    }
  };
  const person = me?.person;
  return (
    <>
      <h1 className="display">{app.local ? 'Connect this app?' : `Connect ${app.name}?`}</h1>
      <p>{app.name} wants to make lessons for you.</p>
      <ul>
        <li>It can open docs and put lessons into your account.</li>
        <li>It can read the docs that you have uploaded here.</li>
        <li>It cannot see your password, your email address or your AI key.</li>
      </ul>
      {app.local
        ? <p>The answer goes to <b>{app.host}</b>, a program on this computer. Only allow it if you have just started this yourself.</p>
        : <p>The answer goes to <b>{app.host}</b>.</p>}
      {!me ? <p role="status">One moment</p> : !person ? (
        <div className="connect__end">
          <p>Sign in first, so that your lessons find you.</p>
          <Google />
        </div>
      ) : (
        <div className="connect__end">
          <p>You are signed in as <b>{person.name}</b>{person.email && person.email !== person.name ? `, ${person.email}` : ''}.</p>
          <div>
            <button type="button" className="btn" disabled={busy} onClick={() => void answer(true)}>Allow</button>
            <button type="button" className="btn btn--plain" disabled={busy} onClick={() => void answer(false)}>No</button>
          </div>
        </div>
      )}
      <p className="ai__note" role="status">{note}</p>
    </>
  );
}

/** Something to copy, like a command. */
export function Copy({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  const copy = async (): Promise<void> => {
    await navigator.clipboard.writeText(text);
    setDone(true);
    window.setTimeout(() => setDone(false), 1600);
  };
  return <span className="copy"><code>{text}</code><button type="button" className="textlink" onClick={() => void copy().catch(() => undefined)}><span role="status">{done ? 'Copied' : 'Copy'}</span></button></span>;
}
