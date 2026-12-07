import {indiaDate} from '../public/js/domain.js';
import {ApiError, digest, driverGuard, driverGuardArgs, limitedBody, randomToken} from './security.js';
import {integer, requirePhone, text} from './rides.js';

export async function operatorDrivers(db) {
  const {results} = await db.prepare(`SELECT id, name, phone, enabled,
    (SELECT COUNT(*) FROM vehicles WHERE driver_id = drivers.id) AS vehicles
    FROM drivers ORDER BY enabled DESC, name`).all();
  return results;
}

export async function issueDriverKey(db, input, id) {
  const key = randomToken();
  const hash = await digest(key);
  if (id) {
    const [result] = await db.batch([
      db.prepare('UPDATE drivers SET key_hash = ?, key_version = key_version + 1 WHERE id = ? AND enabled = 1').bind(hash, id),
      db.prepare('DELETE FROM sessions WHERE driver_id = ?').bind(id),
    ]);
    if (!result.meta.changes) throw new ApiError(404, 'driver_missing');
    return {id, key};
  }
  const name = text(input.name, 70);
  const phone = requirePhone(input.phone);
  const newId = randomToken(16);
  if (input.contactConsent !== true) throw new ApiError(400, 'contact_consent');
  try {
    await db.prepare('INSERT INTO drivers (id, name, phone, whatsapp, key_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(newId, name, phone, phone, hash, Date.now()).run();
  } catch (error) {
    if (String(error.message).includes('drivers.phone')) throw new ApiError(409, 'phone_in_use');
    throw error;
  }
  return {id: newId, name, phone, key};
}

export async function setDriverAccess(db, id, enabled) {
  const replacement = enabled ? null : await digest(randomToken());
  const [result] = await db.batch([
    db.prepare(`UPDATE drivers SET enabled = ?, key_version = key_version + 1, key_hash = COALESCE(?, key_hash)
      WHERE id = ?`).bind(Number(enabled), replacement, id),
    db.prepare('DELETE FROM sessions WHERE driver_id = ?').bind(id),
  ]);
  if (!result.meta.changes) throw new ApiError(404, 'driver_missing');
}

export async function updateProfile(db, session, input) {
  const age = input.age == null ? null : integer(input.age, 18, 90);
  const experience = input.experience == null ? null : integer(input.experience, 0, age == null ? 72 : age - 18);
  const result = await db.prepare(`UPDATE drivers SET name = ?, whatsapp = ?, age = ?, experience = ?, bio = ?
    WHERE id = ? AND ${driverGuard}`).bind(text(input.name, 70), requirePhone(input.whatsapp), age, experience,
    text(input.bio, 300, true), session.driverId, ...driverGuardArgs(session)).run();
  if (!result.meta.changes) throw new ApiError(401, 'sign_in');
}

const fileKinds = new Set(['photo', 'licence', 'vehicle']);
const startsWith = (bytes, signature) => signature.every((byte, i) => bytes[i] === byte);

function matchType(bytes, mime) {
  if (mime === 'image/jpeg') return startsWith(bytes, [255, 216, 255]);
  if (mime === 'image/png') return startsWith(bytes, [137, 80, 78, 71, 13, 10, 26, 10]);
  return mime === 'application/pdf' && startsWith(bytes, [37, 80, 68, 70, 45]);
}

function validateKind(kind) {
  if (!fileKinds.has(kind)) throw new ApiError(404, 'file_missing');
}

export async function uploadFile(db, request, session, kind) {
  validateKind(kind);
  const mime = request.headers.get('content-type');
  const allowed = kind === 'photo' ? ['image/jpeg', 'image/png'] : ['image/jpeg', 'image/png', 'application/pdf'];
  if (!allowed.includes(mime)) throw new ApiError(415, 'invalid_file');
  const bytes = await limitedBody(request, kind === 'photo' ? 250000 : 1000000);
  if (!matchType(bytes, mime)) throw new ApiError(415, 'invalid_file');
  const now = Date.now();
  const statements = [db.prepare(`INSERT INTO driver_files (driver_id, kind, mime, content, uploaded_at)
    SELECT ?, ?, ?, ?, ? WHERE ${driverGuard}
    ON CONFLICT (driver_id, kind) DO UPDATE SET mime = excluded.mime, content = excluded.content,
      uploaded_at = excluded.uploaded_at`).bind(session.driverId, kind, mime, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    now, ...driverGuardArgs(session))];
  if (kind === 'photo') statements.push(db.prepare('UPDATE drivers SET photo_version = ? WHERE id = ? AND changes() > 0').bind(now, session.driverId));
  const [result] = await db.batch(statements);
  if (!result.meta.changes) throw new ApiError(401, 'sign_in');
}

export async function removeFile(db, session, kind) {
  validateKind(kind);
  const statements = [db.prepare(`DELETE FROM driver_files WHERE driver_id = ? AND kind = ? AND ${driverGuard}`)
    .bind(session.driverId, kind, ...driverGuardArgs(session))];
  if (kind === 'photo') statements.push(db.prepare('UPDATE drivers SET photo_version = NULL WHERE id = ? AND changes() > 0').bind(session.driverId));
  await db.batch(statements);
}

export async function driverFile(db, kind, driverId, publicPhoto = false) {
  validateKind(kind);
  const restriction = publicPhoto ? `AND kind = 'photo' AND EXISTS (
    SELECT 1 FROM drivers d JOIN trips t ON t.driver_id = d.id
    WHERE d.id = ? AND d.enabled = 1 AND t.status = 'open' AND t.day >= ?)` : '';
  const extra = publicPhoto ? [driverId, indiaDate()] : [];
  const row = await db.prepare(`SELECT mime, content FROM driver_files WHERE driver_id = ? AND kind = ? ${restriction}`)
    .bind(driverId, kind, ...extra).first();
  if (!row) throw new ApiError(404, 'file_missing');
  const headers = {'Content-Type': row.mime, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff'};
  if (kind !== 'photo') {
    const suffix = {'image/jpeg': 'jpg', 'image/png': 'png', 'application/pdf': 'pdf'}[row.mime];
    headers['Content-Disposition'] = `attachment; filename="bookmax-${kind}.${suffix}"`;
  }
  return new Response(new Uint8Array(row.content), {headers});
}
