// The page shows Hindi in Latin letters, the voice reads it in its own. Nobody is asked for that, no AI and no person.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spelled } from '../engine/hindi';
import { LESSONS } from '../lib/class/index';

const one = (step: string): string => spelled([step])[0]!;
/** Two ways to write the same sound are both right. */
const same = (word: string): string => word.normalize('NFD').replace(/\u093c/g, '').replace(/ँ/g, 'ं').replace(/[^\p{L}\p{M}\p{N}]/gu, '').replace(/यह$/, 'ये').replace(/^वह$/, 'वो').toLowerCase();

test('the lessons that were spelled by hand come out the same', () => {
  let [right, all] = [0, 0];
  const wrong: string[] = [];
  for (const lesson of Object.values(LESSONS).flatMap((l) => Object.values(l))) {
    const steps = lesson.steps.map((s) => s.say.hi as readonly string[]);
    const got = spelled(steps.map(([latin]) => latin!.replace(/\{\w+\}/g, '')));
    steps.forEach(([, hand], i) => {
      const [a, b] = [hand!.split(' '), got[i]!.split(' ')];
      assert.equal(b.length, a.length, 'every word stays one word, or the board loses its time');
      a.forEach((w, k) => {
        all++;
        if (same(w) === same(b[k]!)) right++;
        else wrong.push(`${b[k]} (${w})`);
      });
    });
  }
  assert.ok(all > 800 && right / all > 0.98, `${right} of ${all}: ${wrong.join(', ')}`);
});
test('English and names stay as they are', () => {
  for (const s of ["Okay so let's just say there is an exam.", 'Use the main tab, then call the app and pass the log.', 'const app = express()', 'It is in the file package.json, do not change it.']) assert.equal(one(s), s);
});
test('a word that both languages have is read by its neighbours', () => {
  assert.equal(one('Tum git push karo.'), 'तुम git push करो।');
  assert.equal(one('Is app ko call karo, phir code chalta hai.'), 'इस app को call करो, फिर code चलता है।');
  assert.match(one('Bahut saare log ye app use karte hain.'), /^बहुत सारे लोग ये app use करते हैं।$/);
  assert.match(one('Console mein log dekho.'), /^Console में log देखो।$/);
});
test('nothing breaks on an empty step or on signs alone', () => {
  assert.deepEqual(spelled([]), []);
  assert.deepEqual(spelled(['', '...', '42']).length, 3);
});
