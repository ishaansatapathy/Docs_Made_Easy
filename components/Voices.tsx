'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Lang, Style } from '@/lib/class/types';
import { sampleOf, SAMPLES } from '@/lib/samples';
import { SPEAKERS, speakerOf, type Speaker } from '@/lib/speakers';
import { PickLang, stopAll, STYLES, teacherOf } from './Player';
import { Sprite } from './Sprite';

/**
 * The teacher one has, and behind it all of them: the two teachers, each with a sample to hear, and under them the other voices. Those are a list like the tones of an alarm clock: a tap plays one and chooses it.
 * who: the chosen one of these other voices. first: nobody has chosen yet, so it opens by itself.
 */
export function PickVoice({ style, lang, who, pick, first = false }: { style: Style; lang: Lang; who?: Speaker; pick: (style: Style, lang: Lang, who?: Speaker) => void; first?: boolean }) {
  const box = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const sound = useRef<HTMLAudioElement>(null);
  const [open, setOpen] = useState(false);
  const [heard, setHeard] = useState<Lang>(lang);
  /** The one that is marked among the other voices. */
  const [mark, setMark] = useState<Speaker>('asha');
  /** Who speaks now, and who could not. */
  const [speaks, setSpeaks] = useState<Style | Speaker | ''>('');
  const [mute, setMute] = useState<Style | Speaker | ''>('');
  const chosen = useRef(false);
  const mine = teacherOf(style, who);

  const show = (): void => {
    stopAll();
    setHeard(lang);
    setMark(speakerOf(who));
    setMute('');
    chosen.current = false;
    setOpen(true);
    box.current?.showModal();
  };
  // The one that one has is in sight at once, in the list of the other voices too.
  useEffect(() => {
    if (open) for (const x of ['.tones :checked + img', '[data-mine]']) list.current?.querySelector(x)?.scrollIntoView({ block: 'center' });
  }, [open]);
  useEffect(() => {
    if (first && !box.current?.open) show();
    // Only when one comes to the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const quiet = (): void => {
    sound.current?.pause();
    setSpeaks('');
  };
  const hear = (one: Style | Speaker, l = heard): void => {
    const el = sound.current!;
    setSpeaks(one);
    setMute('');
    el.src = sampleOf(one, l);
    el.play().catch((e: Error) => {
      // Another one was pressed meanwhile: that is fine.
      if (e.name === 'AbortError') return;
      setSpeaks('');
      setMute(one);
    });
  };
  const take = (s: Style): void => {
    chosen.current = true;
    box.current?.close();
    if (s !== style || heard !== lang || first || (s === 'soft' && mark !== who)) pick(s, heard, s === 'soft' ? mark : undefined);
  };
  const progress = (): void => {
    const el = sound.current!;
    list.current?.style.setProperty('--heard', String(el.duration ? el.currentTime / el.duration : 0));
  };

  /** One teacher: the face, the words of the sample, and what one can do. */
  const section = (s: Style, one: Style | Speaker, inside?: ReactNode) => {
    const [on, face, kept] = [speaks === one, teacherOf(s, mark), s === style && !first && (s !== 'soft' || mark === who)];
    return (
      <li key={s} data-on={on || undefined} data-mine={s === style || undefined} data-many={!!inside || undefined}>
        <div className="voices__face"><Sprite key={`${face.sprite} ${on}`} name={face.sprite} {...(on ? { play: face.talk } : {})} fps={4.5} still={face.rest} eager /></div>
        <div className="voices__say">
          <h3>{STYLES[s].label}</h3>
          <p>{STYLES[s].how}</p>
          {inside}
          <blockquote lang={heard === 'hi' ? 'hi-Latn' : 'en'}>{SAMPLES[s][heard]}</blockquote>
          <div className="voices__do">
            {!inside && (
              <button type="button" className="voices__play" onClick={() => (on ? quiet() : hear(one))} aria-label={`${on ? 'Stop' : 'Hear'} ${face.name}`}>
                <Sign on={on} />
                {on ? 'Stop' : 'Listen'}<i aria-hidden="true" />
              </button>
            )}
            <button type="button" className="btn btn--small" onClick={() => take(s)}>{inside ? `${kept ? 'Keep' : 'Learn with'} ${face.name}` : kept ? 'Keep this one' : 'Learn with this one'}</button>
          </div>
          {mute === one && <p className="voices__mute" role="status">This one has no voice yet. The lessons run without sound.</p>}
        </div>
      </li>
    );
  };
  return (
    <>
      <button type="button" className="teacher" onClick={show} aria-haspopup="dialog">
        <img src={mine.photo} width="42" height="42" alt="" suppressHydrationWarning />
        <b suppressHydrationWarning>{mine.label}</b>
        <span>Change</span>
      </button>
      <dialog ref={box} className="voices" aria-labelledby="voices-title" onClose={() => { quiet(); setOpen(false); if (first && !chosen.current) pick(style, heard); }} onClick={(e) => e.target === box.current && box.current.close()}>
        <header>
          <h2 id="voices-title">Who should teach you?</h2>
          <PickLang lang={heard} pick={(l) => { setHeard(l); if (speaks) hear(speaks, l); }} />
          <button type="button" className="voices__x" aria-label="Close" onClick={() => box.current?.close()}>×</button>
        </header>
        <ul ref={list} data-lenis-prevent>
          {open && (
            <>
              {section('story', 'story')}
              {section('problem', 'problem')}
              {section('soft', mark, (
                <fieldset className="tones">
                  <legend className="sr">Voice</legend>
                  {SPEAKERS.map((v) => {
                    const on = speaks === v.id;
                    return (
                      <label key={v.id} data-on={on || undefined}>
                        {/* A tap on the one that speaks stops it. The arrow keys go through the list and play it too. */}
                        <input type="radio" name="speaker" checked={mark === v.id} onChange={() => undefined} onClick={() => { setMark(v.id); if (on) quiet(); else hear(v.id); }} />
                        <img src={v.photo} width="52" height="52" alt="" />
                        <span><b>{v.name}</b><small>{v.how}</small></span>
                        <Sign on={on} />
                        <i aria-hidden="true" />
                      </label>
                    );
                  })}
                </fieldset>
              ))}
            </>
          )}
        </ul>
        <audio ref={sound} preload="none" onTimeUpdate={progress} onPlay={progress} onEnded={() => setSpeaks('')} />
      </dialog>
    </>
  );
}
const Sign = ({ on }: { on: boolean }) => <svg width="20" height="20" viewBox="0 0 22 22" aria-hidden="true">{on ? <path d="M4 2h5v18H4zM13 2h5v18h-5z" fill="currentColor" /> : <path d="M5 1.5v19L20 11z" fill="currentColor" />}</svg>;
