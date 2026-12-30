'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { call, useLive, type Trouble } from '@/lib/course';
import { useMe } from '@/lib/me';
import { Account } from './Account';
import { AiKey } from './AiKey';
import { Reading } from './Classroom';
import { Heading } from './Heading';
import { LinkBox } from './LinkBox';
import { Mine } from './Mine';
import { Sprite } from './Sprite';

/** Where a course begins: a link, a file, or docs that somebody has opened before. */
export function Start({ link }: { link?: string }) {
  const router = useRouter();
  const [trouble, setTrouble] = useState<{ link: string | undefined; why: string }>();
  const [busy, setBusy] = useState(false);
  const { now: known } = useLive<{ id: string; title: string; host: string; pages: number }[]>('/api/docs', () => false);
  const me = useMe();
  const [mine, setMine] = useState<string[]>([]);
  const others = known?.filter((d) => !mine.includes(d.id));
  // What went wrong with another link is old.
  const failed = trouble?.link === link ? trouble?.why : undefined;

  const send = (what: { json: { link: string } } | { file: File }): Promise<void> => call<{ id: string }>('/api/docs', what)
    .then(({ id }) => router.replace(`/learn/${id}`), (e: Trouble) => {
      setTrouble({ link, why: e.message });
      setBusy(false);
    });
  useEffect(() => {
    if (link) void send({ json: { link } });
    // Once for every link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [link]);

  return (
    <>
      <header className="nav"><a className="nav__brand" href="/">Docs Made Easy</a><AiKey /><Account /></header>
      <main id="main" className="room">
        {(link && !failed) || busy ? <Reading /> : (
          <div className="wrap start">
            <Sprite name="student-laptop" play={[0, 1, 2, 3, 2, 1, 4, 5, 6, 7, 7, 7]} fps={6} className="start__figure" eager />
            <Heading as="h1">What do you want to learn?</Heading>
            <p className="lede">{failed ?? 'A link to any docs, a repository, an article or a PDF. We read all of it.'}</p>
            <LinkBox />
            <label className="btn btn--plain start__file">
              Upload a file
              <input type="file" suppressHydrationWarning accept=".pdf,.md,.mdx,.txt,.html,.htm" onChange={(e) => { const file = e.target.files?.[0]; if (file) { setBusy(true); void send({ file }); } }} />
            </label>
            {me?.person && <Mine has={setMine} />}
            {!!others?.length && (
              <section className="start__known">
                <h2>Read already</h2>
                <ul>{others.map((d) => <li key={d.id}><a href={`/learn/${d.id}`}><b>{d.title}</b><span>{d.host}, {d.pages} {d.pages === 1 ? 'page' : 'pages'}</span></a></li>)}</ul>
              </section>
            )}
          </div>
        )}
      </main>
    </>
  );
}
