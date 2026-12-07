import {phoneNumber} from '../public/js/domain.js';

const encoder = new TextEncoder();
const DAY = 86400000;
const productionCookie = '__Host-bookmax-session';
const devCookie = 'bookmax-local-session';

export class ApiError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
  }
}

export async function digest(value) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

export function randomToken(size = 24) {
  const bytes = crypto.getRandomValues(new Uint8Array(size));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

function sameDigest(left, right) {
  let difference = left.length ^ right.length;
  for (let i = 0; i < 64; i++) difference |= (left.charCodeAt(i) || 0) ^ (right.charCodeAt(i) || 0);
  return difference === 0;
}

export const driverGuard = `EXISTS (
  SELECT 1 FROM sessions s JOIN drivers d ON d.id = s.driver_id
  WHERE s.token_hash = ? AND s.role = 'driver' AND s.driver_id = ? AND d.enabled = 1
    AND CAST(d.key_version AS TEXT) = s.auth_version AND s.expires_at > ?
)`;
export const driverGuardArgs = session => [session.hash, session.driverId, Date.now()];

function isLocal(request, env) {
  return env.BOOKMAX_LOCAL_DEV === '1' && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(request.url).hostname);
}

function cookieName(request, env) {
  return isLocal(request, env) ? devCookie : productionCookie;
}

function sessionCookie(request, env, value, duration) {
  const secure = isLocal(request, env) ? '' : '; Secure';
  return `${cookieName(request, env)}=${value}; Path=/; Max-Age=${duration}; HttpOnly; SameSite=Strict${secure}`;
}

export function siteOwnerAvailable(request, env, allowSiteOwner) {
  if (!allowSiteOwner || !env.BOOKMAX_SITE_OWNER_EMAIL || new URL(request.url).origin !== env.BOOKMAX_SITE_ORIGIN) return false;
  return Boolean(request.headers.get('oai-authenticated-user-id')) &&
    request.headers.get('oai-authenticated-user-email')?.toLowerCase() === env.BOOKMAX_SITE_OWNER_EMAIL.toLowerCase();
}

async function operatorVersion(env, provider = 'key') {
  const source = provider === 'sites' ? env.BOOKMAX_SITE_OWNER_EMAIL : env.BOOKMAX_OPERATOR_KEY_HASH;
  return source ? `${provider}:${await digest(`${provider}:${source}`)}` : '';
}

export async function readSession(db, request, env, allowSiteOwner) {
  const cookie = (request.headers.get('cookie') || '').split(';').map(value => value.trim());
  const prefix = `${cookieName(request, env)}=`;
  const token = cookie.find(value => value.startsWith(prefix))?.slice(prefix.length);
  if (!token || !/^[\w-]{43}$/.test(token)) return null;
  const hash = await digest(token);
  const record = await db.prepare(`SELECT s.role, s.driver_id, s.auth_version, d.enabled, d.key_version, d.name
    FROM sessions s LEFT JOIN drivers d ON d.id = s.driver_id
    WHERE s.token_hash = ? AND s.expires_at > ?`).bind(hash, Date.now()).first();
  if (!record) return null;
  if (record.role === 'driver') {
    if (!record.enabled || record.auth_version !== String(record.key_version)) return null;
  } else {
    const provider = record.auth_version.startsWith('sites:') ? 'sites' : 'key';
    if (provider === 'sites' && !siteOwnerAvailable(request, env, allowSiteOwner)) return null;
    if (record.auth_version !== await operatorVersion(env, provider)) return null;
  }
  return {hash, role: record.role, driverId: record.driver_id, name: record.name};
}

async function rateLimit(db, request, env) {
  const now = Date.now();
  const ip = isLocal(request, env) ? 'local' : request.headers.get('CF-Connecting-IP') || 'local';
  const bucket = await digest(`bookmax-login:${ip}`);
  const limit = await db.prepare(`INSERT INTO login_limits (bucket, count, expires_at) VALUES (?, 1, ?)
    ON CONFLICT(bucket) DO UPDATE SET
      count = CASE WHEN expires_at <= ? THEN 1 ELSE MIN(count + 1, 31) END,
      expires_at = CASE WHEN expires_at <= ? THEN excluded.expires_at ELSE expires_at END
    RETURNING count`).bind(bucket, now + 10 * 60000, now, now).first();
  if (limit.count > 30) throw new ApiError(429, 'login_limited');
}

export async function signIn(db, request, env, input, allowSiteOwner) {
  const now = Date.now();
  let role, driverId = null, version, name = null;
  if (input.mode === 'site') {
    if (!siteOwnerAvailable(request, env, allowSiteOwner)) throw new ApiError(401, 'invalid_login');
    role = 'operator';
    version = await operatorVersion(env, 'sites');
  } else {
    await rateLimit(db, request, env);
    const key = String(input.key ?? '').trim();
    if (!/^[A-Za-z0-9_-]{32}$/.test(key)) throw new ApiError(401, 'invalid_login');
    const hash = await digest(key);
    if (input.mode === 'operator') {
      if (!/^[a-f0-9]{64}$/.test(env.BOOKMAX_OPERATOR_KEY_HASH || '') || !sameDigest(hash, env.BOOKMAX_OPERATOR_KEY_HASH)) {
        throw new ApiError(401, 'invalid_login');
      }
      role = 'operator';
      version = await operatorVersion(env);
    } else {
      const driver = await db.prepare(`SELECT id, name, key_hash, key_version, enabled FROM drivers WHERE phone = ?`)
        .bind(phoneNumber(input.phone) || '').first();
      if (!sameDigest(hash, driver?.key_hash || '0'.repeat(64)) || !driver?.enabled) throw new ApiError(401, 'invalid_login');
      role = 'driver';
      driverId = driver.id;
      version = String(driver.key_version);
      name = driver.name;
    }
  }
  const duration = role === 'driver' ? 14 * DAY : 8 * 3600000;
  const token = randomToken(32);
  const old = await readSession(db, request, env, allowSiteOwner);
  const statements = [
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now),
    db.prepare('DELETE FROM login_limits WHERE expires_at <= ?').bind(now),
    db.prepare('INSERT INTO sessions (token_hash, role, driver_id, auth_version, expires_at) VALUES (?, ?, ?, ?, ?)')
      .bind(await digest(token), role, driverId, version, now + duration),
  ];
  if (old) statements.push(db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(old.hash));
  await db.batch(statements);
  return {session: {role, name}, cookie: sessionCookie(request, env, token, duration / 1000)};
}

export async function signOut(db, request, env, session) {
  if (session) await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(session.hash).run();
  return sessionCookie(request, env, '', 0);
}

export function assertSameOrigin(request) {
  if (request.headers.get('origin') !== new URL(request.url).origin) throw new ApiError(403, 'same_origin');
}

export async function limitedBody(request, maxBytes) {
  if (Number(request.headers.get('content-length')) > maxBytes) throw new ApiError(413, 'file_too_big');
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new ApiError(413, 'file_too_big');
    }
    chunks.push(value);
  }
  if (chunks.length === 1) return chunks[0];
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

export async function jsonBody(request) {
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') throw new ApiError(415, 'json_required');
  const bytes = await limitedBody(request, 12000);
  try {
    const input = JSON.parse(new TextDecoder().decode(bytes));
    if (input && typeof input === 'object' && !Array.isArray(input)) return input;
  } catch { /* A malformed body is a client error. */ }
  throw new ApiError(400, 'invalid_input');
}
