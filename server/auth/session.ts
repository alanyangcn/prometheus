import type { WorkerEnv } from '../env';
import type { TunnelRuntime } from '../types';

export type RuntimeSource = TunnelRuntime | (() => TunnelRuntime);
function resolveRuntime(source: RuntimeSource): TunnelRuntime {
  return typeof source === 'function' ? source() : source;
}

export const DEFAULT_KEY = '勿动此默认密钥，有需求请自行通过添加变量KEY进行修改';
export function administrator(env: WorkerEnv): string {
  return env.GO_ON || env.admin || env.PASSWORD || env.password || env.pswd || env.TOKEN || env.KEY || env.UUID || env.uuid || '';
}
export function readCookies(header: string | null, name: string, limit = 8): string[] {
  if (!header) return [];
  const prefix = `${name}=`;
  const values: string[] = [];
  for (const part of header.split(';')) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      const value = trimmed.slice(prefix.length);
      if (value) values.push(value);
      if (values.length >= limit) break;
    }
  }
  return values;
}
export async function identity(runtime: RuntimeSource, env: WorkerEnv, hostname: string) {
  const admin = administrator(env);
  const key = env.KEY || DEFAULT_KEY;
  const hash = await resolveRuntime(runtime).hashIdentity(admin + key);
  const fixed = env.UUID || env.uuid;
  const uuid = fixed && /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(fixed)
    ? fixed.toLowerCase()
    : [hash.slice(0, 8), hash.slice(8, 12), '4' + hash.slice(13, 16), '8' + hash.slice(17, 20), hash.slice(20)].join('-');
  const host = env.HOST ? env.HOST.split(/[\s,]+/)[0].toLowerCase().replace(/^https?:\/\//, '').split('/')[0].split(':')[0] : hostname;
  return { admin, key, uuid, host };
}
export function equals(left: string, right: string): boolean {
  let mismatch = left.length ^ right.length;
  for (let i = 0; i < right.length; i++) mismatch |= (left.charCodeAt(i) || 0) ^ right.charCodeAt(i);
  return mismatch === 0;
}
const SESSION_LIFETIME = 86400;
const encoder = new TextEncoder();

async function sessionKey(env: WorkerEnv): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(JSON.stringify([env.KEY || DEFAULT_KEY, administrator(env)])),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

function sessionPayload(request: Request, expires: string): Uint8Array<ArrayBuffer> {
  return encoder.encode(`${expires}.${request.headers.get('User-Agent') || 'null'}`) as Uint8Array<ArrayBuffer>;
}

export async function authToken(_runtime: RuntimeSource, request: Request, env: WorkerEnv): Promise<string> {
  const expires = String(Math.floor(Date.now() / 1000) + SESSION_LIFETIME);
  const signature = await crypto.subtle.sign('HMAC', await sessionKey(env), sessionPayload(request, expires));
  const hex = Array.from(new Uint8Array(signature), byte => byte.toString(16).padStart(2, '0')).join('');
  return `${expires}.${hex}`;
}

export async function authenticated(_runtime: RuntimeSource, request: Request, env: WorkerEnv): Promise<boolean> {
  if (!administrator(env)) return false;
  const cookies = readCookies(request.headers.get('Cookie'), 'auth');
  if (!cookies.length) return false;
  const now = Math.floor(Date.now() / 1000);
  let hmacKey: CryptoKey | undefined;
  for (const token of cookies) {
    const match = /^(\d{10})\.([a-f0-9]{64})$/.exec(token);
    if (!match) continue;
    const expires = match[1]!;
    const expNum = Number(expires);
    if (expNum <= now || expNum > now + SESSION_LIFETIME + 60) continue;
    const signature = Uint8Array.from(match[2]!.match(/../g)!, hex => parseInt(hex, 16));
    hmacKey ??= await sessionKey(env);
    if (await crypto.subtle.verify('HMAC', hmacKey, signature, sessionPayload(request, expires))) return true;
  }
  return false;
}
export function cookie(request: Request, token: string): string {
  const secure = new URL(request.url).protocol === 'https:';
  return `auth=${token}; Path=/; Max-Age=${token ? SESSION_LIFETIME : 0}; HttpOnly; ${secure ? 'Secure; ' : ''}SameSite=Lax`;
}
