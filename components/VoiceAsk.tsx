'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { call, type Course, type DocsVoice, type Trouble, type Voice } from '@/lib/course';

type Price = Exclude<DocsVoice, { state: 'off' | 'free' }>;
/** One lesson, or the answer to one question. path: where its voice is. yes: records only this, with so many credits at most, as soon as it is written. */
export interface Piece { what: 'lesson' | 'answer'; path: string; yes: (most: number) => void }
const number = (n: number): string => n.toLocaleString('en');
/** Opens the question about the voice from anywhere on the page. piece: this one needs a new yes. */
export const askVoice = (piece?: Piece): void => void window.dispatchEvent(new CustomEvent('ask-voice', { detail: piece }));

/** A voice that costs nothing needs no question: it is on or off, for all docs. */
export const VoiceSwitch = ({ on, turn }: { on: boolean; turn: (on: boolean) => void }) => <button type="button" className="ai__open" aria-pressed={on} onClick={() => turn(!on)}>Voice<b>: {on ? 'on' : 'off'}</b></button>;

/** The question about the voice: only for this lesson, or for all lessons of the docs. It only comes when somebody clicks. */
export function VoiceAsk({ course, price, here, agree, look }: { course: Course; price: Price; /** What is on the board now. */ here: Piece | undefined; agree: (most: number) => Promise<void>; /** Asks for the numbers of this moment. */ look: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const [trouble, setTrouble] = useState('');
  const [busy, setBusy] = useState(false);
  const [asked, setAsked] = useState<Piece>();
  const [open, setOpen] = useState(false);
  const [one, setOne] = useState<{ path: string; now: Voice }>();
  const [all, setAll] = useState(false);
  const on = price.agreed > price.used;
  const piece = asked ?? here;
  /** Nobody can use more than there is. */
  const enough = Math.min(price.most, price.left ?? price.most);
  const now = piece && one?.path === piece.path ? one.now : undefined;
  /** What this piece can still be asked about. While its number is on the way, its place is there already. */
  const single = !!piece && (!now || now.state === 'none');
  const cost = now?.state === 'none' ? now.cost : undefined;
  const whole = price.most > 0;
  const forAll = whole && (all || !single);
  const short = price.left !== undefined && cost !== undefined && cost > price.left;

  useEffect(() => {
    const show = (of?: Piece): void => {
      setTrouble('');
      setAsked(of);
      setAll(false);
      setOpen(true);
      if (box.current?.open) return;
      box.current?.showModal();
      // Not into the number: on a phone the keyboard would cover the question.
      box.current?.querySelector('h2')?.focus();
    };
    const wanted = (e: Event): void => {
      look();
      show((e as CustomEvent<Piece | undefined>).detail ?? undefined);
    };
    window.addEventListener('ask-voice', wanted);
    return () => window.removeEventListener('ask-voice', wanted);
  }, [look]);
  const path = open ? piece?.path : undefined;
  useEffect(() => {
    if (!path) return;
    let gone = false;
    call<Voice>(path).then((v) => !gone && setOne({ path, now: v }), (x: unknown) => !gone && setTrouble((x as Trouble).message));
    return () => {
      gone = true;
    };
  }, [path]);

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
    if (forAll) return void answer(Number(new FormData(e.currentTarget).get('most')));
    if (!piece || cost === undefined) return;
    piece.yes(cost);
    box.current?.close();
  };
  return (
    <>
      <button type="button" className="ai__open" onClick={() => askVoice()}>Voice<b>: {on ? 'on' : 'off'}</b></button>
      <dialog ref={box} className="ai voice" aria-labelledby="voice-title" onClose={() => setOpen(false)} onClick={(e) => e.target === box.current && box.current.close()}>
        {on && !asked ? (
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
            <h2 id="voice-title" tabIndex={-1}>{single || whole ? 'Learn it with a voice?' : 'Everything here has a voice.'}</h2>
            <div className="voice__pick" role="radiogroup" aria-labelledby="voice-title">
              {single && (
                <label>
                  <input type="radio" name="for" checked={!forAll} onChange={() => setAll(false)} />
                  <span><b>Only this {piece.what}</b>{now?.state === 'none' && now.guess ? 'At most, because it is not written yet' : 'Recorded once, then it is saved'}</span>
                  <strong>{cost === undefined ? '...' : number(cost)}<small>credits</small></strong>
                </label>
              )}
              {whole && (
                <label>
                  <input type="radio" name="for" checked={forAll} onChange={() => setAll(true)} />
                  <span><b>{price.used ? 'The rest' : price.lessons === 1 ? 'The lesson' : `All ${number(price.lessons)} lessons`}</b>Each one when you get to it. What you never open costs nothing</span>
                  <strong>{number(price.most)}<small>credits at most</small></strong>
                </label>
              )}
            </div>
            {open && forAll && <label className="voice__stop">Never use more than<input name="most" type="number" inputMode="numeric" min={1} max={price.most} step={1} defaultValue={enough} required /></label>}
            {forAll && price.used > 0 && <p>{number(price.used)} of the {number(price.agreed)} credits you agreed to are used.</p>}
            {price.left !== undefined && <p>You have {number(price.left)} credits left this month{forAll && price.left < price.most ? ', so not every lesson gets a voice yet' : ''}.</p>}
            <p className="ai__note" role="status">{trouble}</p>
            <div className="ai__end">
              <button type="button" className="btn btn--plain" onClick={() => box.current?.close()}>{single || whole ? 'No, without' : 'Close'}</button>
              {(single || whole) && <button type="submit" className="btn" disabled={busy || (!forAll && (cost === undefined || short))}>Yes, with a voice</button>}
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}
