import { createHash, timingSafeEqual } from 'node:crypto';

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

function safeEqual(a, b) {
  const ha = createHash('sha256').update(String(a || '')).digest();
  const hb = createHash('sha256').update(String(b || '')).digest();
  return timingSafeEqual(ha, hb);
}

export function isLoopbackIp(ip) {
  return LOOPBACK.has(String(ip || '').trim());
}

function hubFailure(status, error, profileName) {
  return { ok: false, status, error, ...(profileName ? { profile: { name: profileName } } : {}) };
}

export function createHubAuth(config, { fetchImpl = fetch } = {}) {
  const auth = config.auth || {};
  const required = auth.required !== false;
  const hubBase = String(auth.hubBaseUrl || config.hubBaseUrl || 'http://127.0.0.1:8910').replace(/\/$/, '');
  const timeoutMs = Number(auth.timeoutMs || 4000);
  const requireLearningAccess = auth.requireLearningAccess !== false;
  const allowLoopbackCode = auth.allowAccessCodeLoopback !== false;
  const reviewName = String(config.miniprogram?.reviewName || '').trim();
  const reviewPhone = String(config.miniprogram?.reviewPhone || '').trim();

  async function authenticate({ req, body, ip } = {}) {
    const localCode = allowLoopbackCode && config.accessCode && isLoopbackIp(ip) && safeEqual(body?.code, config.accessCode);
    if (localCode) {
      return {
        ok: true, local: true,
        profile: { id: 'local-test', name: '本地测试', adminEligible: false },
        access: { tier: 'local', canRead: true, canEdit: false }
      };
    }
    if (!required) return hubFailure(401, 'access_code_required');
    const cookie = String(req?.headers?.cookie || '');
    if (!/(?:^|;\s*)ais_session=[^;]{10,}/.test(cookie)) {
      return hubFailure(401, 'learning_login_required');
    }
    let profile;
    try {
      const response = await fetchImpl(hubBase + '/api/me', {
        method: 'GET', redirect: 'error', cache: 'no-store',
        signal: AbortSignal.timeout(timeoutMs),
        headers: { cookie, accept: 'application/json', 'user-agent': 'voice-call/1.0' }
      });
      if (!response.ok) {
        return hubFailure(response.status === 401 ? 401 : 502,
          response.status === 401 ? 'learning_login_required' : 'learning_auth_unavailable');
      }
      const data = await response.json().catch(() => null);
      profile = data?.profile;
    } catch {
      return hubFailure(503, 'learning_auth_unavailable');
    }
    if (!profile || typeof profile.id !== 'string' || !profile.id || profile.id.length > 100) {
      return hubFailure(401, 'learning_login_required');
    }
    const adminEligible = profile.adminEligible === true;
    let access = adminEligible
      ? { tier: 'admin', canRead: true, canEdit: false, adminEligible: true }
      : { tier: 'unknown', canRead: true, canEdit: false };
    if (requireLearningAccess && !adminEligible) {
      try {
        const response = await fetchImpl(hubBase + '/api/learning/access', {
          method: 'GET', redirect: 'error', cache: 'no-store',
          signal: AbortSignal.timeout(timeoutMs),
          headers: {
            cookie, accept: 'application/json',
            'X-Learner-Id': profile.id,
            'user-agent': 'voice-call/1.0'
          }
        });
        if (!response.ok) {
          return hubFailure(response.status === 401 || response.status === 403 ? 403 : 502, 'learning_auth_unavailable');
        }
        access = await response.json().catch(() => null);
        if (!access || typeof access !== 'object') return hubFailure(502, 'learning_auth_unavailable');
      } catch {
        return hubFailure(503, 'learning_auth_unavailable');
      }
      if (access.canRead !== true && access.canEdit !== true) {
        return hubFailure(403, 'learning_access_required', String(profile.name || '').slice(0, 40));
      }
    }
    return {
      ok: true,
      profile: {
        id: String(profile.id),
        name: String(profile.name || '').slice(0, 60),
        adminEligible
      },
      access
    };
  }

  async function loginWithProfile({ name, phone, consent } = {}) {
    const cleanName = String(name || '').trim();
    const cleanPhone = String(phone || '').trim();
    if (!/^[\p{Script=Han}]{2,15}(?:[·・][\p{Script=Han}]{1,14})?$/u.test(cleanName)) {
      return { ok: false, status: 400, error: 'invalid_name' };
    }
    if (!/^1[3-9]\d{9}$/.test(cleanPhone)) {
      return { ok: false, status: 400, error: 'invalid_phone' };
    }
    if (consent !== true) {
      return { ok: false, status: 400, error: 'consent_required' };
    }
    if (reviewName && reviewPhone && cleanName === reviewName && cleanPhone === reviewPhone) {
      return {
        ok: true,
        profile: { id: 'review-tester', name: reviewName, adminEligible: false },
        access: { tier: 'review', canRead: true, canEdit: false }
      };
    }
    let response;
    try {
      response = await fetchImpl(hubBase + '/api/profile', {
        method: 'POST', redirect: 'error', cache: 'no-store',
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          'content-type': 'application/json', accept: 'application/json',
          'user-agent': 'voice-call/1.0'
        },
        body: JSON.stringify({ name: cleanName, phone: cleanPhone, consent: true })
      });
    } catch {
      return hubFailure(503, 'learning_auth_unavailable');
    }
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      if (response.status === 400 || response.status === 401) {
        return {
          ok: false, status: 401, error: 'learning_login_failed',
          message: String(data?.error || '').slice(0, 120)
        };
      }
      return hubFailure(502, 'learning_auth_unavailable');
    }
    const setCookie = response.headers.get('set-cookie') || '';
    const match = /(?:^|[,;]\s*)ais_session=([^;,\s]+)/.exec(setCookie) || /ais_session=([^;,\s]+)/.exec(setCookie);
    if (!match) return hubFailure(502, 'learning_auth_unavailable');
    return authenticate({ req: { headers: { cookie: 'ais_session=' + match[1] } }, body: {}, ip: 'hub-login' });
  }

  return { authenticate, loginWithProfile, mode: required ? 'learning-center' : 'access-code' };
}
