'use client';
import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { call, saveMyAi, useMyAi, type Trouble } from '@/lib/course';

interface Choice { id: string; name: string; model: string }
/** Opens the choice of the AI from anywhere on the page. */
export const chooseAi = (): void => void window.dispatchEvent(new Event('choose-ai'));
export const forgetAi = (): void => saveMyAi(undefined, false);

/** The window to choose an AI with a key, in the middle of a lesson. */
export function AiKey() {
  const box = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = (): void => {
      setOpen(true);
      if (!box.current?.open) box.current?.showModal();
    };
    window.addEventListener('choose-ai', show);
    return () => window.removeEventListener('choose-ai', show);
  }, []);
  const close = (): void => box.current?.close();
  return (
    <dialog ref={box} className="ai" aria-labelledby="ai-title" onClose={() => setOpen(false)} onClick={(e) => e.target === box.current && close()}>
      {open && (
        <div className="ai__in">
          <h2 id="ai-title">Which AI writes your lessons?</h2>
          <p className="ai__note">No key? <Link href="/learn/ai" onClick={close}>Connect your Claude or Codex</Link>, and the plan you have pays.</p>
          <AiForm done={close}><button type="button" className="btn btn--plain" onClick={close}>Cancel</button></AiForm>
        </div>
      )}
    </dialog>
  );
}

/** Choosing an AI and giving its key. The key is tried before it is kept. */
export function AiForm({ done, children }: { done?: () => void; children?: ReactNode }) {
  const mine = useMyAi();
  const [all, setAll] = useState<Choice[]>();
  const [picked, setPicked] = useState('');
  const [models, setModels] = useState<string[]>();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const company = picked || mine?.company || (all?.[0]?.id ?? '');
  useEffect(() => void call<{ companies: Choice[] }>('/api/ai').then((x) => setAll(x.companies), (x: Trouble) => setNote(x.message)), []);

  const pick = (id: string): void => {
    setPicked(id);
    setModels(undefined);
    setNote('');
  };
  const save = async (e: FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const chosen = all?.find((c) => c.id === company);
    if (!chosen) return;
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
      saveMyAi({ company, name: chosen.name, key, model }, form.get('keep') === 'on');
      setModels(found);
      setNote(`${chosen.name} writes your lessons now.`);
      done?.();
    } catch (x) {
      setNote((x as Trouble).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="ai__form" onSubmit={(e) => void save(e)} key={mine?.company ?? ''}>
      <div className="ai__list" role="radiogroup" aria-label="AI">
        {all?.map((c) => <label key={c.id}><input type="radio" name="company" checked={company === c.id} onChange={() => pick(c.id)} /><span><b>{c.name}</b>{c.id === 'ollama' ? 'Free, but slow' : 'Your own key'}</span></label>)}
      </div>
      {company && company !== 'ollama' && (
        <label className="ai__field">Your key<input name="key" type="password" autoComplete="off" spellCheck={false} defaultValue={mine?.company === company ? mine.key : ''} key={company} /></label>
      )}
      {company && models && (
        <label className="ai__field">Model<select name="model" defaultValue={mine?.company === company ? mine.model : ''}><option value="">Choose one</option>{models.map((m) => <option key={m}>{m}</option>)}</select></label>
      )}
      {company && company !== 'ollama' && <label className="ai__keep"><input type="checkbox" name="keep" />Remember it in this browser</label>}
      <p className="ai__note" role="status">{note || (company && company !== 'ollama' ? 'It goes from your browser to our engine with each request. We never save it.' : '')}</p>
      <div className="ai__end">
        {mine && <button type="button" className="textlink ai__forget" onClick={() => { forgetAi(); pick(''); }}>Forget {mine.key ? 'my key' : 'it'}</button>}
        {children}
        <button type="submit" className="btn" disabled={busy || !company}>{busy ? 'Trying it' : 'Use this'}</button>
      </div>
    </form>
  );
}
