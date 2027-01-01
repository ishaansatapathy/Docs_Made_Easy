// Our own voices: a program of its own, because it needs a graphics card.
/** Where our own voices are, and which of them speaks for whom. While we build they run on this computer. An empty VOICE_URL turns them off. */
export const OWN = process.env.VOICE_URL ?? (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:5190');
/** Online nobody can reach this computer. Then our voices come and ask the site for work, and show it VOICE_KEY (pipeline/studio.mjs). */
export const FAR = !OWN && (process.env.VOICE_KEY ?? '').length >= 32;
const OURS = { story: { en: 'hitesh-en', hi: 'hitesh-hi' }, problem: { en: 'piyush-en', hi: 'piyush-hi' } };
/** The voices for the calm lessons that the lab really has. The names are in lib/speakers. */
const SPEAKERS = [];
/** Goes up when the voices were trained again, so that old sounds are not taken for new ones. */
export const TRAINED = 3;
/** Our own voice for this way of teaching, if there is one. It costs nothing. who: the chosen voice of a calm lesson, else the first one. */
export const own = (style, lang, who = 'asha') => ((OWN || FAR) && (style === 'soft' ? SPEAKERS.includes(who) && `${who}-${lang}` : OURS[style][lang])) || undefined;
let seen = { at: 0, up: false };
/** Whether our own voices are running. Asked again after ten seconds. */
export async function awake() {
  if (Date.now() - seen.at > 10_000) seen = { at: Date.now(), up: await fetch(`${OWN}/alive`, { signal: AbortSignal.timeout(1500) }).then((r) => r.ok, () => false) };
  return seen.up;
}
