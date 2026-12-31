'use client';
import { useEffect, useState } from 'react';
import { call, type Trouble } from '@/lib/course';
import { FREE, PLAN_IDS, PLANS, type PlanId, type Room, type Selling } from '@/lib/plans';
import { signIn } from './Account';
import { COLOR, INK, Rough, type Draw } from './Rough';

/** So many docs, as books that lie on each other. They stand on the lower edge. */
const stack = (docs: number): Draw => (rc, w, h, seed) => Array.from({ length: docs }, (_, i) => {
  const [high, wide] = [14, Math.min(w - 26, 150) - ((i * 37) % 5) * 6];
  const [x, y] = [(w - wide) / 2 + (((i * 53) % 7) - 3) * 2.2, h - 3 - (i + 1) * high];
  const color = [COLOR.coral, COLOR.sun, COLOR.sky, COLOR.mint][(i * 3 + docs) % 4]!;
  return [
    rc.rectangle(x, y, wide, high - 1, { seed: seed + i, stroke: INK, strokeWidth: 1.8, roughness: 0.9, bowing: 0.7, fill: color, fillStyle: 'solid' }),
    rc.line(x + 12, y + 1, x + 12, y + high - 2, { seed: seed + i, stroke: INK, strokeWidth: 1.4, roughness: 0.6 }),
  ];
}).flat();
const shelf: Draw = (rc, w, h, seed) => [rc.rectangle(2, 2, w - 4, h - 4, { seed, stroke: INK, strokeWidth: 2.4, roughness: 1.1, bowing: 0.4, fill: '#ffffff', fillStyle: 'solid' })];

const wait = (ms: number): Promise<void> => new Promise((ok) => setTimeout(ok, ms));

/** What docs cost, and how many the person has. */
export function Plans() {
  const [now, setNow] = useState<Selling>();
  const [busy, setBusy] = useState<PlanId>();
  const [said, setSaid] = useState('');

  useEffect(() => {
    let gone = false;
    const url = new URL(window.location.href);
    const back = url.searchParams.get('razorpay_payment_link_id');
    if (back) window.history.replaceState(null, '', url.pathname);
    const look = async (): Promise<void> => {
      const s = await call<Selling>('/api/plans');
      if (gone) return;
      setNow(s);
      if (!s.mine || (!back && !s.mine.open)) return;
      if (back) setSaid('Looking for your payment.');
      for (let i = 0; i < (back ? 8 : 1) && !gone; i++) {
        if (i) await wait(2500);
        const { mine, state } = await call<{ mine: Room; state?: string }>('/api/plans/paid', { json: back ? { id: back } : {} });
        if (gone) return;
        setNow((was) => was && { ...was, mine });
        if (state === 'paid') return setSaid(`Thank you. You have ${mine.total} docs now.`);
        if (state && state !== 'open') break;
      }
      if (back) setSaid('Your payment is not here yet. That can take a few minutes. Open this page again, and it will show it.');
    };
    look().catch((e: unknown) => !gone && setSaid((e as Trouble).message));
    // Whoever goes back from the payment page finds the buttons as they were.
    const again = (e: PageTransitionEvent): void => {
      if (e.persisted) setBusy(undefined);
    };
    window.addEventListener('pageshow', again);
    return () => {
      gone = true;
      window.removeEventListener('pageshow', again);
    };
  }, []);

  const buy = async (plan: PlanId): Promise<void> => {
    if (!now?.mine) return signIn();
    setBusy(plan);
    setSaid('');
    try {
      window.location.assign((await call<{ url: string }>('/api/plans', { json: { plan } })).url);
    } catch (e) {
      setBusy(undefined);
      setSaid((e as Trouble).message);
      if ((e as Trouble).kind === 'login') signIn();
    }
  };
  const { used, total } = now?.mine ?? { used: 0, total: 0 };
  const have = !total ? '' : total === FREE ? (used ? 'Your free docs are in use.' : 'Your free docs are waiting for you.') : `${used} of your ${total} docs in use.`;
  const state = said || (now && !now.on ? 'Buying is not open yet. Until then everything is free.' : have);
  return (
    <>
      <p className="plans__state" role="status">{state}{now?.test && <b>Test mode, no real money moves.</b>}</p>
      <ul className="plans">
        <li>
          <div className="plans__books"><Rough draw={stack(FREE)} /></div>
          <h2>Your first docs</h2>
          <p className="plans__price">Free</p>
          <p className="plans__each">Just sign in</p>
          <a className="btn btn--plain" href="/learn">Start</a>
        </li>
        {PLAN_IDS.map((id) => (
          <li key={id}>
            <div className="plans__books"><Rough draw={stack(PLANS[id].docs)} /></div>
            <h2>{PLANS[id].docs} more docs</h2>
            <p className="plans__price">₹{PLANS[id].rupees}</p>
            <p className="plans__each">About ₹{Math.round(PLANS[id].rupees / PLANS[id].docs)} for each</p>
            <button type="button" className="btn" disabled={!now?.on || !!busy} aria-label={`Buy ${PLANS[id].docs} docs for ₹${PLANS[id].rupees}`} onClick={() => void buy(id)}>{busy === id ? 'Opening' : 'Buy'}</button>
          </li>
        ))}
        <li className="plans__shelf" aria-hidden="true"><Rough draw={shelf} boil={false} /></li>
      </ul>
    </>
  );
}
