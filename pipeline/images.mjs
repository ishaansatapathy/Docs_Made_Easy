// Draws the pictures in art/prompts.json with Gemini.
//
//   npm run art              every picture that isn't there yet
//   npm run art -- id id     only these, drawn again
//
// The key comes from GEMINI_API_KEY in .env. Raw pictures go to art/raw (not in git).
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';

const MODEL = process.env.GEMINI_IMAGE_MODEL ?? 'gemini-nano-banana-3';
const API = 'https://generativelanguage.googleapis.com/v1beta';
const RAW = 'art/raw';
const AT_ONCE = 10;
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };

const key = process.env.GEMINI_API_KEY;
if (!key) {
  console.error('GEMINI_API_KEY is empty in .env');
  process.exit(1);
}

const { style, pictures } = JSON.parse(await readFile('art/prompts.json', 'utf8'));
const only = process.argv.slice(2);
const there = (p) => access(p).then(() => true, () => false);
await mkdir(RAW, { recursive: true });

async function draw(p) {
  const file = join(RAW, `${p.id}.png`);
  if (!only.length && (await there(file))) return `skip ${p.id}`;
  const refs = await Promise.all(
    (p.refs ?? []).map(async (r) => ({ inlineData: { mimeType: MIME[extname(r)], data: (await readFile(r)).toString('base64') } })),
  );
  const body = {
    contents: [{ role: 'user', parts: [...refs, { text: `${p.prompt}\n\n${style[p.style]}` }] }],
    generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: p.aspect, imageSize: p.size ?? '2K' } },
  };
  for (let n = 0; ; n++) {
    const res = await fetch(`${API}/models/${MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if ((res.status === 429 || res.status >= 500) && n < 2) {
      await new Promise((r) => setTimeout(r, 6000 * (n + 1)));
      continue;
    }
    const out = await res.json();
    if (!res.ok) throw new Error(`${res.status} ${out.error?.message?.slice(0, 200)}`);
    const image = out.candidates?.[0]?.content?.parts?.find((x) => x.inlineData)?.inlineData;
    if (!image) throw new Error(out.promptFeedback?.blockReason ?? out.candidates?.[0]?.finishReason ?? 'no picture came back');
    await writeFile(file, Buffer.from(image.data, 'base64'));
    return `ok   ${p.id}`;
  }
}

const todo = pictures.filter((p) => !only.length || only.includes(p.id));
let failed = 0;
await Promise.all(
  Array.from({ length: AT_ONCE }, async () => {
    for (let p = todo.shift(); p; p = todo.shift()) {
      try {
        console.log(await draw(p));
      } catch (e) {
        failed++;
        console.log(`FAIL ${p.id}: ${e.message}`);
      }
    }
  }),
);
process.exitCode = failed ? 1 : 0;
