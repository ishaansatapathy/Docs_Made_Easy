'use client';
import { useEffect, useRef, useState } from 'react';
import { useMe } from '@/lib/me';

/** What the engine says about a login that did not work. */
const WHY: Record<string, string> = {
  no: 'You are not signed in. Nothing has changed.',
  late: 'That took too long. Try it once more.',
  failed: 'Signing in did not work this time. Try it once more.',
  off: 'This way is not switched on yet.',
};

/** Opens the window to sign in from anywhere on the page. */
export const signIn = (): void => void window.dispatchEvent(new Event('sign-in'));

/** On the pages in front of the app: the way in. */
export function Account() {
  const me = useMe();
  // Its place is kept until we know who this is, so that nothing jumps.
  if (!me) return <span className="btn btn--small me__soon" aria-hidden="true">Sign in</span>;
  return me.person ? <a className="btn btn--small" href="/learn">Open your docs</a> : <><button type="button" className="btn btn--small" onClick={signIn}>Sign in</button><SignIn /></>;
}

/** The window to sign in. It also says why the last try did not work. */
export function SignIn() {
  const box = useRef<HTMLDialogElement>(null);
  const [why, setWhy] = useState('');
  useEffect(() => {
    /** The title comes first, not the first button. */
    const show = (said = ''): void => {
      setWhy(said);
      if (box.current?.open) return;
      box.current?.showModal();
      box.current?.querySelector('h2')?.focus();
    };
    const open = (): void => show();
    window.addEventListener('sign-in', open);
    const url = new URL(window.location.href);
    const said = url.searchParams.get('login');
    if (said) {
      url.searchParams.delete('login');
      window.history.replaceState(null, '', url);
      if (WHY[said]) show(WHY[said]);
    }
    return () => window.removeEventListener('sign-in', open);
  }, []);
  return (
    <dialog ref={box} className="ai" aria-labelledby="me-title" onClick={(e) => e.target === box.current && box.current.close()}>
      <div className="me__box">
        <h2 id="me-title" tabIndex={-1}>Sign in</h2>
        <p>Your docs, your questions and how far you are: on every device.</p>
        <Google />
        <p className="ai__note" role="status">{why}</p>
        <p className="me__small">By signing in you agree to our <a href="/terms">terms</a>. Here is <a href="/privacy">what we keep about you</a>.</p>
      </div>
    </dialog>
  );
}

/** It looks the way Google asks for: https://developers.google.com/identity/branding-guidelines. to: the page to come back to, else this one. */
export function Google({ to }: { to?: string }) {
  const [here, setHere] = useState('/learn');
  useEffect(() => setHere(window.location.pathname === '/' ? '/learn' : window.location.pathname + window.location.search), []);
  return (
    <a className="google-button" href={`/api/auth/google?${new URLSearchParams({ to: to ?? here }).toString()}`}>
      <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
      </svg>
      Continue with Google
    </a>
  );
}
