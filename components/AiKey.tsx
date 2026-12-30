'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { call, myAi, saveMyAi, type MyAi, type Trouble } from '@/lib/course';

interface Choice { id: string; name: string; model: string }
/** Opens the choice of the AI from anywhere on the page. */
export const chooseAi = (): void => void window.dispatchEvent(new Event('choose-ai'));

/** The button that shows which AI writes the lessons, and the window to change it. */
export function AiKey() {
  const box = useRef<HTMLDialogElement>(null);
  const [mine, setMine] = useState<MyAi>();
  const [all, setAll] = useState<{ ours: boolean; companies: Choice[] }>();
  const [company, setCompany] = useState('');
  const [models, setModels] = useState<string[]>();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const now = myAi();
    setMine(now);
    setCompany(now?.company ?? '');
    const open = (): void => {
      box.current?.showModal();
      void call<{ ours: boolean; companies: Choice[] }>('/api/ai').then(setAll, () => undefined);
    };
    window.addEventListener('choose-ai', open);
    return () => window.removeEventListener('choose-ai', open);
  }, []);

  const pick = (id: string): void => {
    setCompany(id);
    setModels(undefined);
    setNote('');
  };
  const save = async (e: FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const chosen = all?.companies.find((c) => c.id === company);
    if (!chosen) {
      saveMyAi(undefined, false);
      setMine(undefined);
      box.current?.close();
      return;
    }
    const key = String(form.get('key') ?? '').trim();
    if (!key && company !== 'ollama') return setNote('Paste your key first.');
    setBusy(true);
    try {
      const { models: found } = await call<{ models: string[] }>('/api/ai', { json: { company }, key });
      const model = String(form.get('model') ?? '') || (found.includes(chosen.model) ? chosen.model : '');
      // The key works. If our usual model is not there, the person says which one.
      if (!model || !found.includes(model)) {
        setModels(found);
        setNote('The key works. Now choose a model.');
        return;
      }
      const ai = { company, name: chosen.name, key, model };
      saveMyAi(ai, form.get('keep') === 'on');
      setMine(ai);
      setModels(found);
      box.current?.close();
    } catch (x) {
      setNote((x as Trouble).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" suppressHydrationWarning className="ai__open" onClick={chooseAi}>AI<b>: {mine ? mine.name : 'our key'}</b></button>
      <dialog ref={box} className="ai" aria-labelledby="ai-title" onClick={(e) => e.target === box.current && box.current.close()}>
        <form onSubmit={(e) => void save(e)} key={mine?.company ?? 'ours'}>
          <h2 id="ai-title">Which AI writes your lessons?</h2>
          <div className="ai__list" role="radiogroup" aria-label="AI">
            <label><input type="radio" name="company" checked={!company} onChange={() => pick('')} /><span><b>Our key</b>{all && !all.ours ? 'Not switched on yet' : 'Nothing to set up'}</span></label>
            {all?.companies.map((c) => <label key={c.id}><input type="radio" name="company" checked={company === c.id} onChange={() => pick(c.id)} /><span><b>{c.name}</b>{c.id === 'ollama' ? 'Free, but slow' : 'Your own key'}</span></label>)}
          </div>
          {company && company !== 'ollama' && (
            <label className="ai__field">Your key<input name="key" type="password" autoComplete="off" spellCheck={false} defaultValue={mine?.company === company ? mine.key : ''} /></label>
          )}
          {company && models && (
            <label className="ai__field">Model<select name="model" defaultValue={mine?.company === company ? mine.model : ''}><option value="">Choose one</option>{models.map((m) => <option key={m}>{m}</option>)}</select></label>
          )}
          {company && company !== 'ollama' && <label className="ai__keep"><input type="checkbox" name="keep" />Remember it in this browser</label>}
          <p className="ai__note" role="status">{note || (company && company !== 'ollama' ? 'It goes from your browser to our engine with each request. We never save it.' : '')}</p>
          <div className="ai__end">
            <button type="button" className="btn btn--plain" onClick={() => box.current?.close()}>Cancel</button>
            <button type="submit" className="btn" disabled={busy}>{busy ? 'Trying it' : 'Use this'}</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
