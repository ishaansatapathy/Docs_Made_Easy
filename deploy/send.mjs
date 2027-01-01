// Brings the site from this computer to our server and starts it there. The pictures are not on GitHub, so they come from here.
//   npm run deploy -- --first ubuntu@1.2.3.4    once: gets the server ready
//   npm run deploy -- ubuntu@1.2.3.4            every new version
// Everything after "--" goes to ssh, for example -i key.pem. Keys of the site are never sent: they stand in docs/.env on the server, and only there.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const PARTS = ['app/', 'components/', 'deploy/', 'engine/', 'lib/', 'pipeline/', 'public/', 'teaching/', '.dockerignore', 'Dockerfile', 'instrumentation.ts', 'next.config.ts', 'package.json', 'package-lock.json', 'tsconfig.json'];
/** Not on GitHub, but the site needs them: the pictures, and the recordings of the home page. */
const PICTURES = ['public/art', 'public/people', 'public/symbols', 'public/lesson'];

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

  const lost = PICTURES.filter((p) => !existsSync(p));
  if (lost.length) stop(`These folders are missing on this computer: ${lost.join(', ')}`);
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
