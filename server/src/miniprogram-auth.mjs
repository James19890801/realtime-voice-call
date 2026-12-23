import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

function sha256(value) {
  return createHash('sha256').update(String(value || '')).digest('hex');
}

function openDb(path) {
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  db.exec(`CREATE TABLE IF NOT EXISTS miniprogram_bind_codes (
    code_hash TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL,
    profile_name TEXT,
    expires_at INTEGER NOT NULL,
    used_at INTEGER
  );
  CREATE TABLE IF NOT EXISTS miniprogram_devices (
    token_hash TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL,
    profile_name TEXT,
    bound_at INTEGER NOT NULL,
    access_verified_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );`);
  return {
    db,
    insertCode: db.prepare('INSERT INTO miniprogram_bind_codes (code_hash, profile_id, profile_name, expires_at) VALUES (?, ?, ?, ?)'),
    getCode: db.prepare('SELECT code_hash, profile_id, profile_name, expires_at, used_at FROM miniprogram_bind_codes WHERE code_hash=?'),
    consumeCode: db.prepare('UPDATE miniprogram_bind_codes SET used_at=? WHERE code_hash=? AND used_at IS NULL AND expires_at>?'),
    cleanCodes: db.prepare('DELETE FROM miniprogram_bind_codes WHERE expires_at<?'),
    getDevice: db.prepare('SELECT token_hash, profile_id, profile_name, bound_at, access_verified_at, expires_at FROM miniprogram_devices WHERE token_hash=?'),
    upsertDevice: db.prepare(`INSERT INTO miniprogram_devices (token_hash, profile_id, profile_name, bound_at, access_verified_at, expires_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(token_hash) DO UPDATE SET profile_id=excluded.profile_id, profile_name=excluded.profile_name,
        bound_at=excluded.bound_at, access_verified_at=excluded.access_verified_at, expires_at=excluded.expires_at`),
    close: () => db.close()
  };
}

// Mini-program users prove their AI Learning Center membership by entering a
// one-time bind code issued from the signed-in H5 page. The server then issues
// a long-lived opaque device token bound to that verified profile.
export function createMiniProgramAuth(config, { now = Date.now, storePath, logger = () => {} } = {}) {
  const mp = config.miniprogram || {};
  const enabled = mp.enabled !== false;
  const bindTtlMs = Number(mp.bindTtlMs || 10 * 60_000);
  const grantTtlMs = Number(mp.grantTtlMs || 30 * 24 * 3600_000);
  const path = storePath || config.miniprogramStorePath || '/var/lib/voice-call/miniprogram.sqlite';
  let store = null;
  function getStore() {
    if (!store) store = openDb(path);
    return store;
  }

  function issueBindCode(profile) {
    if (!enabled) return { ok: false, status: 503, error: 'miniprogram_not_configured' };
    if (!profile?.id) return { ok: false, status: 401, error: 'learning_login_required' };
    const at = now();
    const s = getStore();
    try { s.cleanCodes.run(at - 3600_000); } catch {}
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
      try {
        s.insertCode.run(sha256(code), String(profile.id), String(profile.name || '').slice(0, 60), at + bindTtlMs);
        return { ok: true, code, expiresAt: at + bindTtlMs, profile: { name: String(profile.name || '').slice(0, 60) } };
      } catch (error) {
        if (!/UNIQUE|constraint/i.test(String(error?.message || ''))) throw error;
      }
    }
    return { ok: false, status: 503, error: 'bind_code_unavailable' };
  }

  function authenticate({ deviceToken, bindCode } = {}) {
    if (!enabled) return { ok: false, status: 503, error: 'miniprogram_not_configured' };
    const at = now();
    const s = getStore();
    const reviewCode = String(mp.reviewBindCode || '').trim();
    if (reviewCode && typeof bindCode === 'string' && bindCode.trim()) {
      const a = Buffer.from(sha256(bindCode.trim()));
      const b = Buffer.from(sha256(reviewCode));
      if (a.length === b.length && timingSafeEqual(a, b)) {
        const token = randomBytes(24).toString('base64url');
        s.upsertDevice.run(sha256(token), 'review-tester', '审核体验', at, at, at + grantTtlMs);
        return {
          ok: true, deviceToken: token,
          profile: { id: 'review-tester', name: '审核体验', adminEligible: false },
          access: { tier: 'review', canRead: true, canEdit: false, verifiedAt: at }
        };
      }
    }
    if (typeof bindCode === 'string' && bindCode.trim()) {
      const code = bindCode.trim();
      if (!/^\d{6}$/.test(code)) return { ok: false, status: 400, error: 'miniprogram_bind_invalid' };
      const key = sha256(code);
      const row = s.getCode.get(key);
      if (!row || row.used_at || row.expires_at <= at) return { ok: false, status: 400, error: 'miniprogram_bind_invalid' };
      const changed = s.consumeCode.run(at, key, at);
      if (!Number(changed?.changes)) return { ok: false, status: 400, error: 'miniprogram_bind_invalid' };
      const token = randomBytes(24).toString('base64url');
      s.upsertDevice.run(sha256(token), row.profile_id, row.profile_name || '', at, at, at + grantTtlMs);
      return {
        ok: true, deviceToken: token,
        profile: { id: row.profile_id, name: row.profile_name || '学习中心学员', adminEligible: false },
        access: { tier: 'learning-center', canRead: true, canEdit: false, verifiedAt: at }
      };
    }
    if (typeof deviceToken === 'string' && deviceToken.length >= 16 && deviceToken.length <= 200) {
      const row = s.getDevice.get(sha256(deviceToken));
      if (!row) return { ok: false, status: 403, error: 'miniprogram_bind_required' };
      if (row.expires_at <= at) return { ok: false, status: 403, error: 'learning_access_expired' };
      return {
        ok: true,
        profile: { id: row.profile_id, name: row.profile_name || '学习中心学员', adminEligible: false },
        access: { tier: 'learning-center', canRead: true, canEdit: false, verifiedAt: row.access_verified_at }
      };
    }
    return { ok: false, status: 403, error: 'miniprogram_bind_required' };
  }

  return { enabled, issueBindCode, authenticate, close: () => { try { store?.close(); } catch {} store = null; } };
}
