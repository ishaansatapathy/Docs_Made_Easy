// A rented computer with a graphics card at AWS that speaks the lessons. It costs money for every hour it is on, so most of the time it is off.
// When a lesson has to be spoken and nobody is there for it, we turn it on. It turns itself off when it had nothing to do for ten minutes (deploy/voice).
// Our key there may do only this one thing with this one computer: turn it on. So even a stolen key cannot run up a bill.
import { createHash, createHmac } from 'node:crypto';

const sha = (s: string): string => createHash('sha256').update(s).digest('hex');
const mac = (key: string | Buffer, s: string): Buffer => createHmac('sha256', key).update(s).digest();
const TYPE = 'application/x-www-form-urlencoded; charset=utf-8';

export interface Call { method: 'GET' | 'POST'; host: string; region: string; service: string; query?: string; body?: string; id: string; secret: string; at: Date }
/** Signs a request the way AWS wants it (Signature Version 4). The key itself never leaves this server. */
export function signed({ method, host, region, service, query = '', body = '', id, secret, at }: Call): Record<string, string> {
  const time = at.toISOString().replace(/[-:]|\.\d+/g, '');
  const scope = `${time.slice(0, 8)}/${region}/${service}/aws4_request`;
  const names = 'content-type;host;x-amz-date';
  const plain = [method, '/', query, `content-type:${TYPE}`, `host:${host}`, `x-amz-date:${time}`, '', names, sha(body)].join('\n');
  const key = scope.split('/').reduce<string | Buffer>(mac, `AWS4${secret}`);
  const sign = mac(key, ['AWS4-HMAC-SHA256', time, scope, sha(plain)].join('\n')).toString('hex');
  return { 'content-type': TYPE, 'x-amz-date': time, authorization: `AWS4-HMAC-SHA256 Credential=${id}/${scope}, SignedHeaders=${names}, Signature=${sign}` };
}

/** VOICE_MACHINE says where it stands and which one it is: "ap-southeast-2 i-0123456789abcdef0". */
function machine(): { region: string; name: string; id: string; secret: string } | undefined {
  const [, region, name] = /^([a-z]{2}(?:-[a-z]+)+-\d) (i-[0-9a-f]{8,17})$/.exec(process.env.VOICE_MACHINE?.trim() ?? '') ?? [];
  const { AWS_ACCESS_KEY_ID: id, AWS_SECRET_ACCESS_KEY: secret } = process.env;
  return region && name && id && secret ? { region, name, id, secret } : undefined;
}
/** Whether there is such a computer, on or off. */
export const rented = (): boolean => !!machine();

/** These pass by themselves: it is just turning itself off, AWS has no such computer free at the moment, or we asked too often. */
const LATER = /^(IncorrectInstanceState|InsufficientInstanceCapacity|RequestLimitExceeded|InternalError|Unavailable|ServiceUnavailable)$/;
/** Turns it on. If it is on already, nothing happens. Says false if one has to ask again in a while, and throws if it will never work. */
export async function turnOn(go: typeof fetch = fetch): Promise<boolean> {
  const m = machine();
  if (!m) return false;
  const host = `ec2.${m.region}.amazonaws.com`;
  const body = new URLSearchParams({ Action: 'StartInstances', 'InstanceId.1': m.name, Version: '2016-11-15' }).toString();
  let res: Response;
  try {
    res = await go(`https://${host}/`, { method: 'POST', body, headers: signed({ method: 'POST', host, region: m.region, service: 'ec2', body, id: m.id, secret: m.secret, at: new Date() }), signal: AbortSignal.timeout(10_000) });
  } catch {
    return false;
  }
  if (res.ok) return true;
  const code = /<Code>([\w.]+)<\/Code>/.exec(await res.text().catch(() => ''))?.[1] ?? '';
  if (res.status >= 500 || LATER.test(code)) return false;
  throw new Error(`AWS does not turn the voice on: ${code || res.status}`);
}
