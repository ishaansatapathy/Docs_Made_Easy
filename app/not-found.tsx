import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="room"><div className="wrap room__state"><div /><div>
      <h1 className="display">This page is not there.</h1>
      <p className="lede">Maybe the link is old. The docs you have opened are all in one place.</p>
      <p style={{ marginTop: '1.4rem' }}><Link className="btn" href="/learn">Go to your docs</Link></p>
    </div></div></main>
  );
}
