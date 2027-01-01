// The page may show "req.body", the voice says "request dot body". Here every word of a lesson is written the way a teacher says it.
// The number of words stays the same, because every word has its time on the board. A "·" stands for a space inside of one word.

/** Short forms that nobody spells out while typing, and everybody while talking. What people really say short (app, params, async, config, auth, env) is not here. */
const FULL: Record<string, string> = {
  req: 'request', reqs: 'requests', res: 'response', resp: 'response', err: 'error', errs: 'errors', msg: 'message', msgs: 'messages', btn: 'button', btns: 'buttons', ctx: 'context', cb: 'callback', cbs: 'callbacks',
  fn: 'function', fns: 'functions', func: 'function', funcs: 'functions', arg: 'argument', args: 'arguments', argv: 'arg·V', argc: 'arg·C', kwargs: 'keyword·arguments', dir: 'directory', dirs: 'directories', dirname: 'directory·name', src: 'source', dest: 'destination', dst: 'destination', lib: 'library', libs: 'libraries',
  pkg: 'package', pkgs: 'packages', cfg: 'config', conf: 'config', str: 'string', strs: 'strings', num: 'number', nums: 'numbers', len: 'length', idx: 'index', obj: 'object', objs: 'objects', arr: 'array', arrs: 'arrays', val: 'value', vals: 'values',
  elem: 'element', elems: 'elements', attr: 'attribute', attrs: 'attributes', tmp: 'temp', prev: 'previous', curr: 'current', cur: 'current', cmd: 'command', cmds: 'commands', evt: 'event', img: 'image', imgs: 'images', pwd: 'password', usr: 'user', vars: 'variables', impl: 'implementation', mut: 'mutable', ptr: 'pointer', stmt: 'statement', expr: 'expression', decl: 'declaration', desc: 'description', concat: 'concat', utils: 'utils',
  mkdir: 'make·directory', stdin: 'standard·in', stdout: 'standard·out', stderr: 'standard·error', kubectl: 'kube·control', nginx: 'engine·X', nodemon: 'node·mon', dotenv: 'dot·env', gitignore: 'git·ignore', localhost: 'local·host', eslint: 'ES·lint', tsconfig: 'TS·config', jsconfig: 'JS·config', sqlite: 'SQ·lite', postgresql: 'postgres·QL', bcrypt: 'B·crypt', regexp: 'regex',
  vs: 'versus', etc: 'et·cetera', misc: 'miscellaneous', approx: 'approximately', ms: 'milliseconds',
};
/** These are said letter by letter, also when they are written small. */
const LETTERS = new Set('http https url urls uri html css js ts jsx tsx json api apis sql db id ids ui ux cli gui ide os fs ip io uuid csv xss csrf rpc grpc ast orm cdn dns tcp udp ssl tls ssh ftp jwt sdk cpu gpu ram pdf svg png xml yaml npm npx pnpm ascii utf vm vms ai ml llm'.split(' '));
/** Names that are one word, although a capital letter stands in the middle. The others with letters in them (MySQL, OAuth) the voice knows itself. */
const ONE = new Set('JavaScript TypeScript CoffeeScript ActionScript AppleScript WebAssembly GitHub GitLab YouTube LinkedIn WhatsApp PayPal MySQL NoSQL OAuth SaaS PaaS IaaS macOS McDonald'.split(' '));
/** What stands behind a number without a space. */
const UNITS: Record<string, string> = { ms: 'milliseconds', s: 'seconds', sec: 'seconds', secs: 'seconds', min: 'minutes', mins: 'minutes', h: 'hours', hr: 'hours', hrs: 'hours', kb: 'KB', mb: 'MB', gb: 'GB', tb: 'TB', px: 'pixels', x: 'times', fps: 'FPS', k: 'thousand', m: 'million', st: 'st', nd: 'nd', rd: 'rd', th: 'th' };
const ORDER: Record<string, string> = { '1st': 'first', '2nd': 'second', '3rd': 'third', '4th': 'fourth', '5th': 'fifth' };

/** One part of a name: "req", "Body", "userId". */
function part(w: string): string {
  const low = w.toLowerCase();
  // REST and GET are names of their own, only small letters are a short form.
  if (Object.hasOwn(FULL, low) && (w === low || w === w[0]! + low.slice(1))) return FULL[low]!;
  if (LETTERS.has(low)) return low === 'ids' || low === 'urls' || low === 'apis' || low === 'vms' ? `${low.slice(0, -1).toUpperCase()}s` : low.toUpperCase();
  if (ONE.has(w)) return w;
  // userId, createServer, XMLHttpRequest, FastAPI.
  const all = w.split(/(?<=[a-z\d])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/);
  return all.length > 1 && !/^[A-Z]+s$/.test(w) ? all.map(part).join('·') : w;
}
/** A name with everything that code puts between its parts: user_id, __dirname, content-type. */
const name = (w: string): string => w.split(/_+/).filter(Boolean).map((x) => (x.includes('-') ? x.split('-').map(part).join('-') : part(x))).join('·');

function word(w: string): string {
  const [, before = '', core = '', after = ''] = /^([("'`[{<]*)(.*?)([)\]}>"'`.,;:!?…।]*)$/u.exec(w.replace(/(?<=\w)\(\)/g, ''))!;
  if (!/[A-Za-z]/.test(core) || /^https?:|\p{Script=Devanagari}/u.test(core)) return core === '&' ? `${before}and${after}` : w;
  const bare = (marks: string): string => marks.replace(/[()[\]{}<>`]/g, '');
  const said = ((): string => {
    if (Object.hasOwn(ORDER, core)) return ORDER[core]!;
    const unit = /^(\d[\d,.]*)([A-Za-z]+)$/.exec(core);
    if (unit) return Object.hasOwn(UNITS, unit[2]!.toLowerCase()) && !/^(st|nd|rd|th)$/.test(unit[2]!) ? `${unit[1]}·${UNITS[unit[2]!.toLowerCase()]}` : core;
    if (/^\d/.test(core)) return core;
    // --save-dev, -g
    const flag = /^(--?)([A-Za-z][\w-]*)$/.exec(core);
    if (flag) return `${flag[1] === '--' ? 'dash·dash' : 'dash'}·${flag[2]!.split('-').map(part).join('·')}`;
    let t = core.replace(/&/g, '·and·').replace(/[([{]+/g, '·');
    // A path: /users/:id, ./src/index.js. But and/or is only two words.
    const path = /^\.{0,2}\/\w|^~\//.test(t) || /\w\/.*\.\w+$/.test(t);
    if (path) t = t.replace(/^~|^\.{1,2}(?=\/)/, '').replace(/^\//, 'slash·').replace(/\//g, '·slash·').replace(/:/g, '');
    // .env and .gitignore. Between two parts the voice says the dot itself.
    const hidden = /(^|·)\.(?=[A-Za-z])/;
    t = t.replace(hidden, '$1dot·');
    return t.split('·').map((x) => x.split('.').map((y) => y.split('/').map(name).join('/')).join('.')).filter(Boolean).join('·');
  })();
  return `${bare(before)}${said || core}${bare(after)}`;
}
/** Writes one step the way it is spoken, word for word. */
export const aloud = (step: string): string => step.split(/\s+/).filter(Boolean).map(word).join(' ');

/** Short forms in what a writer lets somebody say, each with the full word. */
export function short(say: string): [string, string][] {
  const found = new Map<string, string>();
  for (const w of say.match(/(?<![\w-])[a-z]+(?![\w-])/gi) ?? []) {
    const full = Object.hasOwn(FULL, w) ? FULL[w]! : undefined;
    // What only sounds different ("nginx", "ms") may be written as it is.
    if (full && !full.includes('·') && !['vs', 'ms', 'concat', 'utils', 'regexp'].includes(w)) found.set(w, full);
  }
  return [...found];
}
