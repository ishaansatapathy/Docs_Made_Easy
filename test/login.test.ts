// Signing in, against a company that this test plays: it signs real notes, and sometimes wrong ones.
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, test } from 'node:test';

const [good, bad] = [generateKeyPairSync('ec', { namedCurve: 'P-256' }), generateKeyPairSync('ec', { namedCurve: 'P-256' })];
const codes = new Map<string, { challenge: string; nonce: string }>();
let issuer = '';
/** What the note says instead of the truth. */
let lie: Record<string, unknown> = {};
let key = good.privateKey;
const b64 = (o: unknown): string => Buffer.from(JSON.stringify(o)).toString('base64url');
const server = createServer(async (req, res) => {
  const path = new URL(req.url!, issuer).pathname;
  const json = (o: unknown, status = 200): void => void res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(o));
  if (path.endsWith('/openid-configuration')) return json({ issuer, authorization_endpoint: `${issuer}/authorize`, token_endpoint: `${issuer}/token`, jwks_uri: `${issuer}/keys`, response_types_supported: ['code'], subject_types_supported: ['public'], id_token_signing_alg_values_supported: ['ES256'], authorization_response_iss_parameter_supported: true });
  if (path === '/keys') return json({ keys: [{ ...good.publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'ES256', use: 'sig' }] });
  let text = '';
  for await (const part of req) text += part;
  const form = new URLSearchParams(text);
  const code = codes.get(form.get('code') ?? '');
  codes.delete(form.get('code') ?? '');
  if (!code || form.get('client_secret') !== 'secret' || form.get('redirect_uri') !== 'http://localhost:5180/api/auth/google/callback' || createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url') !== code.challenge) return json({ error: 'invalid_grant' }, 400);
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: 'ES256', kid: 'k1' })}.${b64({ iss: issuer, aud: 'our-id', sub: '42', iat: now, exp: now + 600, nonce: code.nonce, email: 'anna@gmail.com', email_verified: true, name: 'Anna', ...lie })}`;
  json({ access_token: 'a', token_type: 'Bearer', id_token: `${body}.${sign('sha256', Buffer.from(body), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}` });
});
await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
issuer = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
after(() => void server.close());
Object.assign(process.env, { ENGINE_ALLOW_LOCAL: '1', LOGIN_TEST: issuer, GOOGLE_ID: 'our-id', GOOGLE_SECRET: 'secret' });
const { arrive, isOn, leave, ownPage } = await import('../engine/login');

const SITE = 'http://localhost:5180';
/** The person says yes at the company, and their browser comes back with this. */
async function trip() {
  const { url, trip: t } = await leave('google', SITE, '/learn');
  const code = randomBytes(8).toString('hex');
  codes.set(code, { challenge: url.searchParams.get('code_challenge')!, nonce: url.searchParams.get('nonce')! });
  return { url, t, back: (more: Record<string, string> = {}) => `?${new URLSearchParams({ code, state: t.state, iss: issuer, ...more }).toString()}` };
}

test('somebody signs in, and we learn who they are', async () => {
  const { url, t, back } = await trip();
  assert.equal(url.searchParams.get('redirect_uri'), `${SITE}/api/auth/google/callback`);
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.ok(!url.href.includes(t.verifier));
  assert.deepEqual(await arrive(t, SITE, back()), { company: 'google', sub: '42', name: 'Anna', email: 'anna@gmail.com', proven: true });
  await assert.rejects(arrive(t, SITE, back()), 'a code works once');
});
test('an address counts as proven only if the company is sure', async () => {
  for (const [said, proven] of [[{ email: 'a@other.com' }, false], [{ email: 'a@other.com', hd: 'other.com' }, true], [{ email_verified: false }, false], [{ email: undefined }, false]] as const) {
    lie = said;
    const { t, back } = await trip();
    assert.equal((await arrive(t, SITE, back())).proven, proven, JSON.stringify(said));
  }
  lie = {};
});
test('a wrong note opens nothing', async () => {
  const past = Math.floor(Date.now() / 1000) - 3600;
  for (const wrong of [{ aud: 'other-app' }, { iss: 'https://evil.example' }, { nonce: 'other' }, { exp: past, iat: past - 600 }, { sub: undefined }]) {
    lie = wrong;
    const { t, back } = await trip();
    await assert.rejects(arrive(t, SITE, back()), JSON.stringify(wrong));
  }
  lie = {};
  key = bad.privateKey;
  const forged = await trip();
  await assert.rejects(arrive(forged.t, SITE, forged.back()), 'signed by somebody else');
  key = good.privateKey;
});
test('only the same browser can finish what it began', async () => {
  const [a, b] = [await trip(), await trip()];
  await assert.rejects(arrive(a.t, SITE, b.back()), 'the state of another trip');
  const c = await trip();
  await assert.rejects(arrive({ ...c.t, verifier: a.t.verifier }, SITE, c.back()), 'the verifier of another trip');
  const d = await trip();
  await assert.rejects(arrive(d.t, SITE, d.back({ iss: 'https://evil.example' })), 'another company');
});
test('the trip ends on one of our own pages', () => {
  assert.deepEqual(['/learn/abc?lesson=1', null, 'https://evil.example/x', '//evil.example', '/\\evil.example', 'javascript:alert(1)', '/api/auth/out'].map((to) => ownPage(to, SITE)), ['/learn/abc?lesson=1', '/learn', '/learn', '/learn', '/learn', '/learn', '/learn']);
});
test('a way without keys is off', () => {
  assert.equal(isOn('google'), true);
  process.env.GOOGLE_SECRET = '';
  assert.equal(isOn('google'), false);
  process.env.GOOGLE_SECRET = 'secret';
});
