'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { note, saveNote, type Course, type DocsVoice, type Trouble } from '@/lib/course';

type Price = Exclude<DocsVoice, { state: 'off' }>;
const number = (n: number): string => n.toLocaleString('en');
/** Opens the question about the voice from anywhere on the page. more: what was agreed is not enough. */
export const askVoice = (more = false): void => void window.dispatchEvent(new CustomEvent('ask-voice', { detail: more }));

/** The one question about the voice, for all lessons of the docs together. It comes by itself when the docs are new, and never again after an answer. */
export function VoiceAsk({ course, price, agree, look }: { course: Course; price: Price; agree: (most: number) => Promise<void>; /** Asks for the numbers of this moment. */ look: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const [trouble, setTrouble] = useState('');
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(false);
  const place = `voice ${course.id}`;
  const on = price.agreed > price.used;
  /** Nobody can use more than there is. */
  const enough = Math.min(price.most, price.left ?? price.most);
  const lessons = price.lessons === 1 ? 'the lesson' : `all ${number(price.lessons)} lessons`;

  useEffect(() => {
    const open = (): void => {
      setTrouble('');
      if (box.current?.open) return;
      box.current?.querySelector('form')?.reset();
      box.current?.showModal();
      // Not into the number: on a phone the keyboard would cover the question.
      box.current?.querySelector('h2')?.focus();
    };
    const wanted = (e: Event): void => {
      setMore((e as CustomEvent<boolean>).detail);
      look();
      open();
    };
    if (price.state === 'ask' && note<string>(place, '') !== 'no') open();
    window.addEventListener('ask-voice', wanted);
    return () => window.removeEventListener('ask-voice', wanted);
  }, [price.state, place, look]);

  const answer = async (most: number): Promise<void> => {
    setBusy(true);
    try {
      await agree(most);
      box.current?.close();
    } catch (x) {
      setTrouble((x as Trouble).message);
    } finally {
      setBusy(false);
    }
  };
  const save = (e: FormEvent<HTMLFormElement>): void => {
    e.preventDefault();
    void answer(Number(new FormData(e.currentTarget).get('most')));
  };
  return (
    <>
      <button type="button" className="ai__open" onClick={() => askVoice()}>Voice<b>: {on ? 'on' : 'off'}</b></button>
      {/* However it is closed: whoever does not say yes is not asked again. */}
      <dialog ref={box} className="ai voice" aria-labelledby="voice-title" onClose={() => saveNote(place, 'no')} onClick={(e) => e.target === box.current && box.current.close()}>
        {on && !more ? (
          <div className="voice__in">
            <h2 id="voice-title" tabIndex={-1}>The voice is on.</h2>
            <p>{number(price.used)} of {number(price.agreed)} credits are used for {course.title}. Every lesson you get to is recorded once, then it is saved.</p>
            <p className="ai__note" role="status">{trouble}</p>
            <div className="ai__end">
              <button type="button" className="btn btn--plain" disabled={busy} onClick={() => void answer(0)}>Stop recording</button>
              <button type="button" className="btn" onClick={() => box.current?.close()}>Keep it on</button>
            </div>
          </div>
        ) : (
          <form onSubmit={save} key={enough}>
            <h2 id="voice-title" tabIndex={-1}>{price.used ? 'Go on with a voice?' : 'Learn it with a voice?'}</h2>
            {price.used > 0 && <p>{number(price.used)} of the {number(price.agreed)} credits you agreed to are used.</p>}
            <p>Your teacher explains {price.used ? 'the rest' : lessons} of {course.title} out loud. For everything together that takes at most</p>
            <p className="voice__most"><b>{number(price.most)}</b> credits</p>
            <p>{price.used ? '' : 'We ask this once. '}A lesson is recorded when you get to it, the next one a little ahead. What you never open costs nothing.</p>
            {price.left !== undefined && <p>You have {number(price.left)} credits left this month{price.left < price.most ? ', so not every lesson gets a voice yet' : ''}.</p>}
            <label className="voice__stop">Never use more than<input name="most" type="number" inputMode="numeric" min={1} max={price.most} step={1} defaultValue={enough} required /></label>
            <p className="ai__note" role="status">{trouble}</p>
            <div className="ai__end">
              <button type="button" className="btn btn--plain" onClick={() => box.current?.close()}>No, without</button>
              <button type="submit" className="btn" disabled={busy}>Yes, with a voice</button>
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}
