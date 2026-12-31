// Our own voices: a program of its own, because it needs a graphics card.
/** Where our own voices are, and which of them speaks for whom. While we build they run on this computer. An empty VOICE_URL turns them off. */
export const OWN = process.env.VOICE_URL ?? (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:5190');
const OURS = { story: { en: 'hitesh-en', hi: 'hitesh-hi' }, problem: { en: 'piyush-en', hi: 'piyush-hi' }, soft: {} };
/** Goes up when the voices were trained again, so that old sounds are not taken for new ones. */
export const TRAINED = 1;
/** Our own voice for this way of teaching, if there is one. It costs nothing. */
export const own = (style, lang) => (OWN && OURS[style][lang]) || undefined;
let seen = { at: 0, up: false };
/** Whether our own voices are running. Asked again after ten seconds. */
export async function awake() {
  if (Date.now() - seen.at > 10_000) seen = { at: Date.now(), up: await fetch(`${OWN}/alive`, { signal: AbortSignal.timeout(1500) }).then((r) => r.ok, () => false) };
  return seen.up;
}
