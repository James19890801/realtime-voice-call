import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

function sign(payload, secret) {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

export function issueSessionToken(secret, { sessionId, ttlMs = 120_000, now = Date.now(), profile } = {}) {
  if (typeof secret !== 'string' || secret.length < 32) throw new Error('session_secret_required');
  if (!/^[A-Za-z0-9_-]{8,128}$/.test(sessionId || '')) throw new Error('invalid_session_id');
  const claims = { sid: sessionId, iat: now, exp: now + ttlMs, n: randomBytes(8).toString('hex') };
  if (profile?.id && /^[A-Za-z0-9_-]{1,100}$/.test(profile.id)) claims.pid = profile.id;
  if (profile?.name) claims.pname = String(profile.name).slice(0, 60);
  if (profile?.adminEligible === true) claims.padmin = true;
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return { token: payload + '.' + sign(payload, secret), claims };
}

export function verifySessionToken(token, secret, { now = Date.now() } = {}) {
  if (typeof token !== 'string' || token.length > 1024 || typeof secret !== 'string' || secret.length < 32) return null;
  const dot = token.lastIndexOf('.');
  if (dot <= 0 || dot === token.length - 1) return null;
  const payload = token.slice(0, dot);
  const given = Buffer.from(token.slice(dot + 1));
  const expected = Buffer.from(sign(payload, secret));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  let claims;
  try { claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); } catch { return null; }
  if (!claims || typeof claims.sid !== 'string' || !Number.isFinite(claims.exp)) return null;
  if (claims.exp < now) return null;
  return claims;
}

export function newSessionId() {
  return 'vc_' + randomBytes(12).toString('hex');
}
