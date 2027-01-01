import { connection } from 'next/server';
import type { ReactNode } from 'react';

/** A page that is only read. */
export async function Paper({ title, children }: { title: string; children: ReactNode }) {
  // Our settings are read on the server that runs, not on the one that builds.
  await connection();
  const contact = process.env.CONTACT_EMAIL;
  return (
    <>
      <header className="nav"><a className="nav__brand" href="/">Docs Made Easy</a></header>
      <main id="main" className="wrap paper">
        <h1 className="display">{title}</h1>
        {children}
        {contact && <><h2>Questions</h2><p>Write to <a href={`mailto:${contact}`}>{contact}</a>.</p></>}
      </main>
    </>
  );
}
