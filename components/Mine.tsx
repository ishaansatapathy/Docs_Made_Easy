'use client';
import { useEffect, useState } from 'react';
import { call } from '@/lib/course';

interface Doc { doc: string; title: string; host: string; pages: number; lessons: number; seen: number; opened: number }
const DAY = 86_400_000;
/** "today", "yesterday" or the date. */
function when(at: number): string {
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / DAY);
  return days < 1 ? 'today' : days === 1 ? 'yesterday' : new Date(at).toLocaleDateString('en', { day: 'numeric', month: 'long', ...(days > 300 ? { year: 'numeric' } : {}) });
}
/** The docs of the person who has signed in, and how far they are. has: tells the page which ones are in this list. */
export function Mine({ has }: { has: (docs: string[]) => void }) {
  const [docs, setDocs] = useState<Doc[]>();
  useEffect(() => void call<Doc[]>('/api/me/history').then(setDocs, () => undefined), []);
  useEffect(() => has(docs?.map((d) => d.doc) ?? []), [docs, has]);
  const forget = (d: Doc): void => {
    setDocs((was) => was?.filter((x) => x !== d));
    for (const kind of ['last', 'seen']) localStorage.removeItem(`${kind} ${d.doc}`);
    // If it did not work, it stands there again.
    void call(`/api/me/history?doc=${encodeURIComponent(d.doc)}`, { method: 'DELETE' }).catch(() => call<Doc[]>('/api/me/history').then(setDocs, () => undefined));
  };
  if (!docs?.length) return null;
  return (
    <section className="start__known mine">
      <h2>Your docs</h2>
      <ul>
        {docs.map((d) => (
          <li key={d.doc}>
            <a href={`/learn/${d.doc}`}>
              <b>{d.title}</b>
              <span>{d.host}, opened {when(d.opened)}</span>
              <span className="mine__bar"><i style={{ scale: `${d.lessons ? d.seen / d.lessons : 0} 1` }} /></span>
              <span>{d.seen} of {d.lessons} lessons</span>
            </a>
            <button type="button" aria-label={`Remove ${d.title} from your docs`} title="Remove" onClick={() => forget(d)}>×</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
