'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { call, useLive, useMyAi } from '@/lib/course';
import { clearNotes, knowMe, type AppNow, type Doc, type Me } from '@/lib/me';
import { SignIn, signIn } from './Account';
import { AiKey } from './AiKey';
import { nameFor } from './YourAi';

interface Home {
  me: Me;
  docs: Doc[];
  /** Asks for the docs and the person once more. */
  look: () => void;
  forget: (d: Doc) => void;
  /** The place for the lessons of the docs that are open. */
  slot: HTMLElement | null;
  /** What the connected app is doing right now. */
  app?: AppNow;
}
const Here = createContext<Home>({ me: { ways: [] }, docs: [], look: () => undefined, forget: () => undefined, slot: null });
export const useHome = (): Home => useContext(Here);

/** Ends the visit. The next person at this computer starts with nothing. */
export async function leave(path: string, method: 'POST' | 'DELETE'): Promise<void> {
  await call(path, { method });
  clearNotes();
  window.location.assign('/');
}

const capital = (t: string): string => `${t[0]!.toUpperCase()}${t.slice(1)}`;

const ICONS = {
  docs: 'M4 4.5A1.5 1.5 0 0 1 5.5 3H16v14H5.5A1.5 1.5 0 0 0 4 18.5zM4 18.5A1.5 1.5 0 0 0 5.5 20H16v-3M8 7h4',
  ai: 'M11 3v3M5 9a3 3 0 0 1 3-3h6a3 3 0 0 1 3 3v5a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3zM9 11v1.5M13 11v1.5M2.5 11v2M19.5 11v2',
  person: 'M11 11a3.7 3.7 0 1 0 0-7.4A3.7 3.7 0 0 0 11 11zM4 19c.6-3.6 3.4-5.5 7-5.5s6.4 1.9 7 5.5',
  menu: 'M3 6h16M3 11h16M3 16h16',
  out: 'M9 4H5v14h4M13 7.5 16.5 11 13 14.5M16 11H9',
} as const;
export const Icon = ({ name }: { name: keyof typeof ICONS }) => <svg className="icon" width="22" height="22" viewBox="0 0 22 22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={ICONS[name]} /></svg>;

/** Everything behind the front page: on the left the way around, on the right one thing at a time. It stays while the person goes from page to page. */
export function Shell({ first, children }: { first: { me: Me; docs: Doc[] }; children: ReactNode }) {
  const path = usePathname();
  const [now, setNow] = useState(first);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  /** On a phone the left side is only there when it is wanted. The page on which it was opened: so it closes with the next one. */
  const [open, setOpen] = useState('');
  const [busy, setBusy] = useState(false);
  const key = useMyAi();
  const { me, docs } = now;
  const { person } = me;
  const inDocs = /^\/learn\/[0-9a-f]{16}$/.test(path);
  const app = me.apps?.[0]?.app;

  useEffect(() => knowMe(first.me), [first.me]);
  const look = useCallback((): void => {
    if (!first.me.person) return;
    void Promise.all([call<Me>('/api/me'), call<Doc[]>('/api/me/history')]).then(([m, d]) => setNow({ me: m, docs: d }), () => undefined);
  }, [first.me.person]);
  // Back from a lesson, the list knows what happened there. The same after an app was connected in another window.
  const [was, setWas] = useState(path);
  useEffect(() => {
    if (was === path) return;
    setWas(path);
    if (!inDocs) look();
  }, [was, path, inDocs, look]);
  useEffect(() => {
    window.addEventListener('focus', look);
    return () => window.removeEventListener('focus', look);
  }, [look]);
  const forget = useCallback((d: Doc): void => {
    setNow((n) => ({ ...n, docs: n.docs.filter((x) => x.doc !== d.doc) }));
    for (const kind of ['last', 'mark', 'seen']) localStorage.removeItem(`${kind} ${d.doc}`);
    // If it did not work, it stands there again.
    void call(`/api/me/history?doc=${encodeURIComponent(d.doc)}`, { method: 'DELETE' }).then(look, look);
  }, [look]);
  // One line for all pages. Whoever uses a key has no app that anybody waits for.
  const { now: doing } = useLive<AppNow>(app && !key ? '/api/me/app' : undefined, (n) => n.state !== 'none');
  const home = useMemo((): Home => ({ me, docs, look, forget, slot, ...(doing ? { app: doing } : {}) }), [me, docs, look, forget, slot, doing]);

  const out = (): void => {
    setBusy(true);
    leave('/api/auth/out', 'POST').catch(() => setBusy(false));
  };
  const go = (href: string, icon: keyof typeof ICONS, name: string, more?: string) => (
    <Link href={href} prefetch={href === '/learn' ? null : true} aria-current={path === href ? 'page' : undefined}><Icon name={icon} /><span>{name}</span>{more && <small>{more}</small>}</Link>
  );
  return (
    <Here value={home}>
      <div className={`app ${open === path ? 'is-open' : ''}`}>
        <a className="skip" href="#main">Skip to content</a>
        <header className="app__bar">
          <button type="button" aria-expanded={open === path} aria-controls="side" onClick={() => setOpen(open === path ? '' : path)}><Icon name="menu" />{inDocs ? 'Lessons' : 'Menu'}</button>
          <Link className="nav__brand" href="/learn">Docs Made Easy</Link>
        </header>
        <button type="button" className="app__shade" aria-label="Close the menu" tabIndex={-1} onClick={() => setOpen('')} />
        <aside className="side" id="side" onClick={(e) => (e.target as Element).closest('a, .course__open') && setOpen('')}>
          <Link className="nav__brand side__brand" href="/learn">Docs Made Easy</Link>
          {inDocs ? (
            <div className="side__room">
              <Link className="side__back" href="/learn">{person ? 'Your docs' : 'All docs'}</Link>
              <div className="side__slot" ref={setSlot} />
            </div>
          ) : (
            <nav className="side__nav" aria-label="Main">
              {go('/learn', 'docs', person ? 'Your docs' : 'Docs')}
              {go('/learn/ai', 'ai', 'Your AI', key?.name ?? (app && app.length < 14 ? app : app ? 'Connected' : 'Not set'))}
              {person && go('/learn/account', 'person', 'Account')}
            </nav>
          )}
          <div className="side__end">
            {doing && doing.state !== 'none' && <Link className="side__app" href="/learn/ai" data-state={doing.state} role="status"><i aria-hidden="true" /><span><b>{capital(nameFor(doing.app))}</b><small>{doing.state === 'writing' ? `writes: ${doing.title ?? 'your lesson'}` : doing.state === 'there' ? 'is connected' : 'is not open'}</small></span></Link>}
            {person ? (
              <>
                <Link className="side__me" href="/learn/account"><i aria-hidden="true">{([...person.name][0] ?? '?').toUpperCase()}</i><span><b>{person.name}</b>{me.room && <small>{me.room.used} of {me.room.total} docs in use</small>}</span></Link>
                <button type="button" className="side__out" disabled={busy} onClick={out}><Icon name="out" />Sign out</button>
              </>
            ) : <button type="button" className="btn btn--small" onClick={signIn}>Sign in</button>}
          </div>
        </aside>
        <main id="main" className="app__main">{children}</main>
        <AiKey />
        <SignIn />
      </div>
    </Here>
  );
}
