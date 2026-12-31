'use client';
import { useEffect, useRef, useState } from 'react';
import { LESSONS, trackId, type Sample, type TrackId } from '@/lib/class';
import timing from '@/lib/class/timing.json';
import type { Doc, Lang, Timing } from '@/lib/class/types';
import { Heading } from './Heading';
import { PickLang, PickStyle, Player, Stage } from './Player';

const TIMING: Record<TrackId, Timing[]> = timing;
/** The sample chapters. The names are those of the real docs, the first one is the lesson. */
const DOCS: Record<Doc, { name: string; url: string; chapters: string[] }> = {
  rust: { name: 'The Rust Book', url: 'doc.rust-lang.org/book', chapters: ['Why Rust?', 'Hello, Cargo!', 'Variables and mutability', 'What is ownership?', 'References and borrowing', 'The slice type'] },
  rag: { name: 'LangChain docs', url: 'docs.langchain.com', chapters: ['How RAG works', 'Document loaders', 'Text splitters', 'Embedding models', 'Vector stores', 'Retrievers'] },
};

interface Open { doc: Doc; style: Sample; lang: Lang }
/** Opens a sample lesson from anywhere on the page. What is not named stays as it is. */
export const openLesson = (what: Partial<Open>): void => void window.dispatchEvent(new CustomEvent('lesson', { detail: what }));

export function Board() {
  const [open, setOpen] = useState<Open>({ doc: 'rust', style: 'story', lang: 'en' });
  const sound = useRef(false);
  const pick = (what: Partial<Open>): void => setOpen((was) => ({ ...was, ...what }));
  useEffect(() => {
    const go = (e: Event): void => pick((e as CustomEvent<Partial<Open>>).detail);
    window.addEventListener('lesson', go);
    return () => window.removeEventListener('lesson', go);
  }, []);
  const { doc, style, lang } = open;
  const id = trackId(doc, style, lang);
  return (
    <section className="class" id="demo">
      <div className="wrap">
        <div className="class__head">
          <div className="class__title">
            <Heading>Press play. Watch it draw.</Heading>
            <p className="lede">Same docs, two teaching styles. Switch and compare.</p>
          </div>
          <PickStyle from={['story', 'problem']} style={style} pick={(s) => pick({ style: s })} />
        </div>
        <Stage>
          <Player key={id} lesson={LESSONS[doc][style]} time={TIMING[id]} lang={lang} title={DOCS[doc].chapters[0]!} audio={`/lesson/${id}.mp3`} keepSound={sound}
            top={(
              <>
                <div className="player__tabs" role="group" aria-label="Docs">
                  {(Object.keys(DOCS) as Doc[]).map((d) => <button key={d} type="button" suppressHydrationWarning aria-pressed={d === doc} onClick={() => pick({ doc: d })}><b>{DOCS[d].name}</b><span>{DOCS[d].url}</span></button>)}
                </div>
                <PickLang lang={lang} pick={(l) => pick({ lang: l })} />
              </>
            )}
            side={<ol>{DOCS[doc].chapters.map((c, i) => <li key={c} aria-current={i ? undefined : 'true'}><i>{i + 1}</i>{c}</li>)}</ol>} />
        </Stage>
      </div>
    </section>
  );
}
