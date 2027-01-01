import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Account } from '@/components/Account';
import { Plans } from '@/components/Plans';

export const metadata: Metadata = { title: 'Pricing: Docs Made Easy', description: 'Your first docs are free. Pay once for more, no subscription.' };

export default async function Page() {
  await connection();
  const contact = process.env.CONTACT_EMAIL;
  return (
    <>
      <header className="nav"><a className="nav__brand" href="/">Docs Made Easy</a><Account /></header>
      <main id="main" className="wrap pricing">
        <h1 className="display">Your first docs are free.</h1>
        <p className="lede">Pay once for more. There is no subscription, and your docs have no end date.</p>
        <Plans />
        <section className="pricing__team">
          <div><h2>For a team</h2><p>Tell us how many people and how many docs. We find a price together.</p></div>
          {contact && <a className="btn btn--sun" href={`mailto:${contact}?subject=${encodeURIComponent('Docs Made Easy for our team')}`}>Write to us</a>}
        </section>
        <section className="pricing__ask">
          <h2>What counts as one docs?</h2>
          <p>One link or one file. All of expressjs.com is one, with every chapter, every style, both languages and all your questions.</p>
          <h2>What stays free?</h2>
          <p>Every lesson that is written already. You can watch those from any docs, and they do not count.</p>
          <h2>Who writes the lessons?</h2>
          <p>Your own AI does, with a key or with <a href="/learn/ai">the app you already have</a>, like Claude or Codex. That is why the price here is so small. What your AI costs you is between you and its company.</p>
          <h2>What if I change my mind?</h2>
          <p>Then you can <a href="/refunds">get your money back</a>.</p>
        </section>
      </main>
    </>
  );
}
