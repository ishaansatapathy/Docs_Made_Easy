// A link from outside must never lead to this computer or a private network.
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { get, link, Refused } = await import('../engine/net');

test('private and strange links are refused', () => {
  for (const bad of ['file:///C:/Windows/win.ini', 'ftp://example.com/x', 'http://localhost:3000', 'http://127.0.0.1/', 'http://127.1/', 'http://2130706433/', 'http://0x7f.0.0.1/', 'http://10.0.0.5/', 'http://192.168.1.1/admin', 'http://169.254.169.254/latest/meta-data', 'http://[::1]/', 'http://[::ffff:10.0.0.1]/', 'http://[fd00::1]/', 'http://intranet/', 'http://printer.local/', 'http://user:secret@example.com/', 'javascript:alert(1)', 'not a link at all']) {
    assert.throws(() => link(bad), Refused, bad);
  }
});
test('real links are taken the way people type them', () => {
  assert.equal(link('expressjs.com').href, 'https://expressjs.com/');
  assert.equal(link('  https://doc.rust-lang.org/book/#top ').href, 'https://doc.rust-lang.org/book/');
  assert.equal(link('http://example.com:8080/docs').href, 'http://example.com:8080/docs');
});
test('nothing is fetched from a private address', async () => {
  await assert.rejects(get('http://127.0.0.1:5180/'), Refused);
});
