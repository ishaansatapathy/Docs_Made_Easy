// Signing in with a company that knows the person already. We never see a password: the company sends the person back to us with a note that only it can sign.
// Both speak OpenID Connect, so one way fits all: https://developers.google.com/identity/openid-connect/openid-connect and https://platform.claude.com/docs/en/manage-claude/oauth-apps/sign-in-with-claude-flow
import * as oidc from 'openid-client';
import type { Login } from './accounts';

export const WAYS = {
  google: { name: 'Google', issuer: 'https://accounts.google.com', id: 'GOOGLE_ID', secret: 'GOOGLE_SECRET' },
  claude: { name: 'Claude', issuer: 'https://identity.anthropic.com/users', id: 'CLAUDE_ID', secret: 'CLAUDE_SECRET' },
} as const;
export type Way = keyof typeof WAYS;
export const isWay = (s: string): s is Way => Object.hasOwn(WAYS, s);
/** Whether we have what this company asks of us. */
export const isOn = (way: Way): boolean => !!process.env[WAYS[way].id] && !!process.env[WAYS[way].secret];

/** What has to be the same when the person comes back. It waits in a cookie of their browser. */
export interface Trip { way: Way; state: string; nonce: string; verifier: string; /** The page they came from. */ to: string; /** Somebody who is signed in adds this way to their account. */ add?: boolean }

const place = globalThis as { docsLogins?: Map<string, Promise<oidc.Configuration>> };
const known = (place.docsLogins ??= new Map());
/** The addresses of a company, asked for once. test: another address for its rules, and no encryption, for a company that a test plays. */
function company(way: Way): Promise<oidc.Configuration> {
  const { issuer, id, secret } = WAYS[way];
  const test = process.env.ENGINE_ALLOW_LOCAL ? process.env.LOGIN_TEST : undefined;
  const key = `${way} ${process.env[id]} ${test ?? ''}`;
  let found = known.get(key);
  if (!found) {
    found = oidc.discovery(new URL(test ?? issuer), process.env[id]!, undefined, oidc.ClientSecretPost(process.env[secret]!), { timeout: 10, execute: [oidc.enableNonRepudiationChecks, ...(test ? [oidc.allowInsecureRequests] : [])] });
    known.set(key, found);
    found.catch(() => known.delete(key));
  }
  return found;
}
const back = (site: string, way: Way): string => `${site}/api/auth/${way}/callback`;

/** Where to send the person, and what to remember until they are back. */
export async function leave(way: Way, site: string, to: string, add = false): Promise<{ url: URL; trip: Trip }> {
  const config = await company(way);
  const trip: Trip = { way, state: oidc.randomState(), nonce: oidc.randomNonce(), verifier: oidc.randomPKCECodeVerifier(), to, ...(add ? { add } : {}) };
  const url = oidc.buildAuthorizationUrl(config, {
    redirect_uri: back(site, way), scope: 'openid email profile', state: trip.state, nonce: trip.nonce, code_challenge: await oidc.calculatePKCECodeChallenge(trip.verifier), code_challenge_method: 'S256',
    // Many people have a private and a work account. Google would take the last one without a word.
    ...(way === 'google' ? { prompt: 'select_account' } : {}),
  });
  return { url, trip };
}
/** They are back. Checks everything: that it is the same trip, that the note is signed by the company, meant for us, and fresh. query: what stands after the ? of the address. */
export async function arrive(trip: Trip, site: string, query: string): Promise<Login> {
  const config = await company(trip.way);
  const tokens = await oidc.authorizationCodeGrant(config, new URL(`${back(site, trip.way)}${query}`), { expectedState: trip.state, expectedNonce: trip.nonce, pkceCodeVerifier: trip.verifier, idTokenExpected: true });
  const { sub, name, email, email_verified: verified, hd } = tokens.claims()!;
  const address = typeof email === 'string' ? email : undefined;
  return {
    company: trip.way, sub, ...(typeof name === 'string' ? { name } : {}), ...(address ? { email: address } : {}),
    // Google has checked every address once, but it only knows of its own whether they still belong to the same person.
    proven: verified === true && !!address && (trip.way !== 'google' || /@(gmail|googlemail)\.com$/i.test(address) || typeof hd === 'string'),
  };
}
/** Only a page of ours may be the end of the trip. */
export function ownPage(to: string | null, site: string): string {
  try {
    const url = new URL(to || '/learn', site);
    return url.origin === new URL(site).origin && !url.pathname.startsWith('/api/') ? url.pathname + url.search : '/learn';
  } catch {
    return '/learn';
  }
}
