// Makes the short samples from which one chooses a teacher: public/lesson/hello-<style or name>-<lang>.mp3. Free, with our own voices. Needs the voice lab and ffmpeg.
//   node --env-file=.env --import ./engine/node.mjs pipeline/samples.mjs [style or name]
import { mkdirSync, writeFileSync } from 'node:fs';
import { aloud } from '../engine/aloud.ts';
import { spelled } from '../engine/hindi.ts';
import { SAMPLES } from '../lib/samples.ts';
import { SPEAKERS } from '../lib/speakers.ts';
import { own } from './own.mjs';
import { record } from './record.mjs';

mkdirSync('public/lesson', { recursive: true });
const all = Object.keys(SAMPLES).flatMap((style) => (style === 'soft' ? SPEAKERS.map(({ id }) => ({ style, who: id, name: id })) : [{ style, name: style }]));
for (const { style, who, name } of all) for (const [lang, text] of Object.entries(SAMPLES[style])) {
  if (process.argv[2] && process.argv[2] !== name) continue;
  if (!own(style, lang, who)) {
    console.log(`${name} ${lang}: nobody speaks it yet`);
    continue;
  }
  const read = (lang === 'hi' ? spelled([text]) : [text]).map(aloud)[0];
  const { mp3, time } = await record({ style, lang, ...(who ? { who } : {}), steps: [{ shown: text, read }] });
  writeFileSync(`public/lesson/hello-${name}-${lang}.mp3`, mp3);
  console.log(`${name} ${lang}: ${time[0].end.toFixed(1)} s, ${Math.round((time[0].words.length / time[0].end) * 60)} words a minute. ${read}`);
}
