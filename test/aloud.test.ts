// Code is shown as code and said as a teacher says it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aloud, short } from '../engine/aloud';

const cases: [shown: string, said: string][] = [
  ['Read it from req.body, not from req.params.', 'Read it from request.body, not from request.params.'],
  ['And this req and res, the request and the response?', 'And this request and response, the request and the response?'],
  ['Then res.send() answers, or next(err).', 'Then response.send answers, or next·error.'],
  ['Ab req dot body mein dekho, err aaya?', 'Ab request dot body mein dekho, error aaya?'],
  ['Give it a fn, a cb and two args.', 'Give it a function, a callback and two arguments.'],
  ['Req stands first.', 'request stands first.'],
  ['useState and userId and createServer', 'use·State and user·ID and create·Server'],
  ['A TypeError from XMLHttpRequest in FastAPI.', 'A Type·Error from XML·HTTP·Request in Fast·API.'],
  ['JavaScript, TypeScript, GitHub and WebAssembly stay.', 'JavaScript, TypeScript, GitHub and WebAssembly stay.'],
  ['The user_id is in __dirname.', 'The user·ID is in directory·name.'],
  ['Open app.js, package.json and Node.js.', 'Open app.JS, package.JSON and Node.JS.'],
  ['Put it into .env and .gitignore.', 'Put it into dot·env and dot·git·ignore.'],
  ['Go to /users/:id or ./src/index.js.', 'Go to slash·users·slash·ID or slash·source·slash·index.JS.'],
  ['This and/or that.', 'This and/or that.'],
  ['It takes 200ms, 10kb and 3x more, the 2nd time.', 'It takes 200·milliseconds, 10·KB and 3·times more, the second time.'],
  ['npm install --save-dev and -g', 'NPM install dash·dash·save·dev and dash·g'],
  ['kubectl and nginx on localhost', 'kube·control and engine·X on local·host'],
  ['GET, POST, REST, IDs and URLs.', 'GET, POST, REST, IDs and URLs.'],
  ['Version 18.2 costs $5, right?', 'Version 18.2 costs $5, right?'],
  ['अब req.body में देखो।', 'अब request.body में देखो।'],
  ['Is it ok, as us and I say it?', 'Is it ok, as us and I say it?'],
  ['Q & A (the short one)', 'Q and A the short one'],
];
test('short forms, code and paths are said in full', () => {
  for (const [shown, said] of cases) assert.equal(aloud(shown), said);
});
test('every word stays one word, or the board loses its time', () => {
  for (const [shown] of cases) assert.equal(aloud(shown).split(' ').length, shown.split(' ').length, shown);
  assert.equal(aloud('... ( ) -- a'), '... ( ) -- a');
});
test('the editor sees short forms that a writer lets somebody say', () => {
  assert.deepEqual(short('So req dot body has it, and the err goes to next.'), [['req', 'request'], ['err', 'error']]);
  assert.deepEqual(short('The request is there, the app starts, nginx too, in 5 ms.'), []);
});
