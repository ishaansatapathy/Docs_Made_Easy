'use client';

/** Stands in for a page that broke. The lessons are saved, so trying again loses nothing. */
export default function Broken({ retry }: { error: Error; retry: () => void }) {
  return (
    <main className="room"><div className="wrap room__state"><div /><div>
      <h1 className="display">Something broke here.</h1>
      <p className="lede">That is our mistake. Your lessons are saved, nothing is lost.</p>
      <p style={{ marginTop: '1.4rem' }}><button type="button" className="btn" onClick={() => retry()}>Try again</button></p>
    </div></div></main>
  );
}
