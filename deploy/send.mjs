// Brings the site from this computer to our server and starts it there. The pictures are not on GitHub, so they come from here.
//   npm run deploy -- --first ubuntu@1.2.3.4    once: gets the server ready
//   npm run deploy -- ubuntu@1.2.3.4            every new version
//   npm run deploy -- railway                   every new version, if the site runs at Railway
//   npm run deploy -- voice https://example.com ubuntu@1.2.3.4    the voices, onto a rented computer with a graphics card
// Everything after "--" goes to ssh, for example -i key.pem. Keys of the site are never sent: they stand in docs/.env on the server, and only there. Only the voices get one, VOICE_KEY: with it they show the site who they are.
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PARTS = ['app/', 'components/', 'deploy/', 'engine/', 'lib/', 'pipeline/', 'public/', 'teaching/', '.dockerignore', 'Dockerfile', 'instrumentation.ts', 'next.config.ts', 'package.json', 'package-lock.json', 'tsconfig.json'];
/** Not on GitHub, but the site needs them: the pictures, and the recordings of the home page. */
const PICTURES = ['public/art', 'public/people', 'public/symbols', 'public/lesson'];
/** What speaks: programs, what was learned from the teachers, and the sums by which the big models are checked. */
const VOICES = ['app/engine.py', 'app/lively.py', 'app/page.html', 'app/say.py', 'app/server.py', 'app/words.py', 'data/voices.json', 'models/lively', 'models/sums.txt', 'vox/lesson.py', 'vox/many.py', 'vox/voice.py'];

const stop = (why) => {
  console.error(why);
  process.exit(1);
};
const git = (...a) => spawnSync('git', ['ls-files', '-z', ...a], { encoding: 'utf8', maxBuffer: 1e8 }).stdout.split('\0').filter(Boolean);
/** What is sent. Files that git ignores are only taken from these folders. Keys never go along, and no recording but those of the home page. */
export function files() {
  const known = [...git('--cached', '--others', '--exclude-standard'), ...git('--others', '--ignored', '--exclude-standard', '--', ...PICTURES)];
  return [...new Set(known)].filter((f) => PARTS.some((p) => (p.endsWith('/') ? f.startsWith(p) : f === p)) && !/(^|\/)\.env|\.(pem|key)$/.test(f) && (f.startsWith('public/lesson/') || !/\.(mp3|wav)$/.test(f)) && existsSync(f)).sort();
}
if (import.meta.main) {
  const args = process.argv.slice(2);
  const first = args[0] === '--first';
  const to = first ? args.slice(1) : args;
  if (!to.length) stop('Where to? For example: npm run deploy -- ubuntu@1.2.3.4');
  const ssh = (command, input) => new Promise((done) => {
    const line = spawn('ssh', [...to, command], { stdio: [input ? 'pipe' : 'inherit', 'inherit', 'inherit'] });
    line.on('error', () => stop('There is no ssh on this computer.')).on('exit', done);
    if (!input) return;
    // If the line breaks, its exit code says so.
    line.stdin.on('error', () => undefined);
    if (typeof input === 'string') line.stdin.end(input);
    else input.pipe(line.stdin);
  });
  if (first) process.exit(await ssh('sh -s', readFileSync('deploy/server.sh', 'utf8').replace(/\r/g, '')));

  if (to[0] === 'voice') {
    const [, site, ...where] = to;
    if (!/^https:\/\/[\w.-]+$/.test(site ?? '') || !where.length) stop('For example: npm run deploy -- voice https://example.com ubuntu@1.2.3.4');
    if (existsSync('.env')) process.loadEnvFile('.env');
    const key = process.env.VOICE_KEY ?? '';
    if (key.length < 32) stop('VOICE_KEY is missing in .env, or shorter than 32 letters.');
    const lab = process.env.VOICE_LAB || '../Docs voice lab';
    if (!existsSync(join(lab, 'models/lively/clips.pt'))) stop(`The voice lab is not in "${lab}". VOICE_LAB says where it is.`);
    to.splice(0, 2);
    const send = async (from, into, list) => {
      const pack = spawn('tar', ['-czf', '-', '-C', from, ...list], { stdio: ['ignore', 'pipe', 'inherit'] });
      const packed = new Promise((done) => pack.on('exit', done));
      if (await ssh(`mkdir -p voice/${into} && tar -xzf - -C voice/${into}`, pack.stdout) || await packed) stop('Not everything arrived.');
    };
    console.log('Sending the voices.');
    if (await ssh('umask 077 && mkdir -p voice && cat > voice/voice.env', `SITE=${site}\nVOICE_KEY=${key}\nVOICE_URL=http://localhost:5190\n`)) stop('It does not answer.');
    await send(lab, 'lab', VOICES);
    await send('.', 'site', ['deploy/voice', 'pipeline', 'teaching/rhythm.json', 'package.json']);
    console.log('Setting it up. The first time this takes about twenty minutes.');
    process.exit(await ssh("sed -i 's/\\r$//' voice/site/deploy/voice/* && bash voice/site/deploy/voice/setup.sh"));
  }

  const lost = PICTURES.filter((p) => !existsSync(p));
  if (lost.length) stop(`These folders are missing on this computer: ${lost.join(', ')}`);
  if (to[0] === 'railway') {
    // Its own program sends either too little (without the pictures) or too much (with the keys). So it gets a folder with exactly our files.
    const railway = (...a) => spawnSync('railway', a, { stdio: 'inherit', shell: process.platform === 'win32' }).status;
    if (railway('status')) stop('First once: npm i -g @railway/cli, then "railway login" and "railway link" in this folder.');
    const all = files();
    const dir = mkdtempSync(join(tmpdir(), 'docs-made-easy-'));
    let went;
    try {
      for (const f of all) cpSync(f, join(dir, f));
      console.log(`Sending ${all.length} files.`);
      went = railway('up', process.platform === 'win32' ? `"${dir}"` : dir, '--path-as-root', '--no-gitignore', '--ci');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    process.exit(went ?? 1);
  }
  if (await ssh('test -s docs/.env')) stop('The server is not ready: either it does not answer, or docs/.env is missing there. engine/README.md says what belongs into it.');
  const all = files();
  console.log(`Sending ${all.length} files.`);
  const pack = spawn('tar', ['-czf', '-', '-T', '-'], { stdio: ['pipe', 'pipe', 'inherit'] });
  pack.stdin.end(`${all.join('\n')}\n`);
  const packed = new Promise((done) => pack.on('exit', done));
  if (await ssh('cd docs && rm -rf next && mkdir next && tar -xzf - -C next', pack.stdout) || await packed) stop('Not everything arrived. The site that runs there was not touched.');
  console.log('Building and starting it. The first time this takes some minutes.');
  process.exit(await ssh('cd docs && sh next/deploy/start.sh'));
}
