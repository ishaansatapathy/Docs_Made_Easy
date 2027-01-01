// A small pretended voice lab: every word is one second of a low tone. After a sentence it only takes a very short breath, and says where that is, as the real one does.
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

const tone = (words: string[]): string => {
  const n = 24000 * words.length;
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(24000, 24); b.writeUInt32LE(48000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(i % 24000 > 21600 && /[.?!]$/.test(words[Math.floor(i / 24000)]!) ? 0 : Math.round(9000 * Math.sin(i / 20)), 44 + i * 2);
  return b.toString('base64');
};
export interface Lab { url: string; /** What it was asked to speak. */ asked: { voice: string; steps: string[][]; slow?: boolean }[]; /** From now on nothing works. */ breaks: boolean; close: () => void }
export async function lab(): Promise<Lab> {
  const server = createServer((req, res) => {
    const parts: Buffer[] = [];
    req.on('data', (d: Buffer) => parts.push(d)).on('end', () => {
      if (req.url === '/alive') return res.end('{}');
      const body = JSON.parse(Buffer.concat(parts).toString()) as Lab['asked'][number];
      it.asked.push(body);
      res.write('{"done": 1, "of": 2}\n{"alive": true}\n');
      return res.end(`${JSON.stringify(it.breaks ? { wrong: 'out of memory' } : { steps: body.steps.map((s) => ({ audio: tone(s), starts: s.map((_, i) => i), rests: s.flatMap((w, i) => (i < s.length - 1 && /[.?!]$/.test(w) ? [[i, i + 0.9, i + 1]] : [])) })) })}\n`);
    });
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const it: Lab = { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, asked: [], breaks: false, close: () => void server.close() };
  return it;
}
