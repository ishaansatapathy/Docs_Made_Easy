// The studio: speaks the lessons of the site with the graphics card of this computer. It asks the site for work, so nothing here has to be open to the internet.
//   npm run studio -- https://example.com
//   npm run studio -- https://example.com --idle 10    ends after ten minutes without work, for a rented computer that is turned off then
// Needs the voice lab on this computer (it can be started and stopped at any time), ffmpeg, and in .env the same VOICE_KEY that the site has.
import { pathToFileURL } from 'node:url';
import { awake } from './own.mjs';
import { record } from './record.mjs';

const wait = (ms, signal) => new Promise((ok) => {
  const t = setTimeout(ok, ms);
  signal?.addEventListener('abort', () => (clearTimeout(t), ok()), { once: true });
});
const now = () => new Date().toLocaleTimeString('en-GB');

/** Works until signal ends it. every: so often it says that it is still speaking. idle: after so long without work it ends by itself. All in milliseconds. */
export async function studio({ site, key, signal, say = console.log, every = 15_000, idle = Infinity }) {
  const send = (path, init = {}) => fetch(new URL(`/api/studio${path}`, site), { method: 'POST', ...init, headers: { authorization: `Bearer ${key}`, ...init.headers }, signal: AbortSignal.any([AbortSignal.timeout(120_000), ...(signal ? [signal] : [])]) });
  const tell = (name, what = {}) => send(`/${name}`, { headers: { 'content-type': 'application/json' }, body: JSON.stringify(what) });
  let [state, tries, last] = ['', 0, Date.now()];
  const is = (text) => {
    if (text !== state) say(`${now()} ${text}`);
    state = text;
  };
  while (!signal?.aborted && Date.now() - last < idle) {
    // As long as the lab is closed we do not ask. So the site knows that nobody can speak.
    if (!(await awake())) {
      is('The voice lab is not running. Waiting for it.');
      await wait(5000, signal);
      continue;
    }
    let order;
    try {
      const res = await send('');
      if (res.status === 401) throw Object.assign(new Error('The site does not know this VOICE_KEY.'), { end: true });
      if (!res.ok) throw new Error(`The site says ${res.status}.`);
      tries = 0;
      is(`Ready for ${new URL(site).host}.`);
      order = res.status === 204 ? undefined : await res.json();
    } catch (e) {
      if (signal?.aborted) break;
      if (e.end) throw e;
      is(`No connection to ${new URL(site).host}. Trying again.`);
      // Never all at once, and never more than once a minute after a long time.
      await wait(Math.min(60_000, 1000 * 2 ** tries++) * (0.75 + Math.random() / 2), signal);
      continue;
    }
    if (!order) continue;
    const began = Date.now();
    const sign = setInterval(() => void tell(order.name).catch(() => undefined), every);
    try {
      const { mp3, time } = await record(order);
      const form = new FormData();
      form.set('sound', new Blob([mp3], { type: 'audio/mpeg' }), `${order.name}.mp3`);
      form.set('time', JSON.stringify(time));
      // The work is done, so a short break of the line must not lose it. The recording is kept here too: if the site asks again, it is there at once.
      let res;
      for (let go = 0; !res?.ok && go < 5 && !signal?.aborted; go++) {
        if (go) await wait(2000 * go, signal);
        res = await send(`/${order.name}`, { body: form }).catch(() => undefined);
      }
      say(`${now()} ${res?.ok ? 'Spoken' : 'Spoken, but the site did not take it'}: ${order.style} ${order.lang}, ${Math.round(time.at(-1).end)} seconds of sound in ${Math.round((Date.now() - began) / 1000)} seconds.`);
    } catch (e) {
      say(`${now()} That did not work: ${e.message}`);
      await tell(order.name, { wrong: String(e.message) }).catch(() => undefined);
    } finally {
      clearInterval(sign);
      last = Date.now();
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [site, key] = [process.argv[2] || process.env.SITE, process.env.VOICE_KEY ?? ''];
  if (!site || !/^https?:\/\//.test(site)) throw new Error('Which site? npm run studio -- https://example.com');
  if (key.length < 32) throw new Error('VOICE_KEY is missing in .env, or shorter than 32 letters.');
  // Whoever hears this word could take the lessons and bring wrong ones.
  if (site.startsWith('http://') && !['localhost', '127.0.0.1'].includes(new URL(site).hostname)) throw new Error('Only over https.');
  const end = new AbortController();
  process.once('SIGINT', () => end.abort());
  const idle = process.argv.indexOf('--idle');
  await studio({ site, key, signal: end.signal, ...(idle > 0 ? { idle: Number(process.argv[idle + 1]) * 60_000 } : {}) });
}
