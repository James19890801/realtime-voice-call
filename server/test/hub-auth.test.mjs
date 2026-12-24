import test from 'node:test';
import assert from 'node:assert/strict';
import { createHubAuth, isLoopbackIp } from '../src/hub-auth.mjs';

const baseConfig = {
  accessCode: 'ABCD1234',
  auth: {
    required: true,
    hubBaseUrl: 'http://127.0.0.1:8910',
    requireLearningAccess: true,
    allowAccessCodeLoopback: true,
    timeoutMs: 1000
  }
};

function req(cookie) {
  return { headers: cookie ? { cookie } : {} };
}

test('loopback detection and loopback access code bypass', async () => {
  assert.equal(isLoopbackIp('127.0.0.1'), true);
  assert.equal(isLoopbackIp('::1'), true);
  assert.equal(isLoopbackIp('47.76.173.254'), false);
  const hub = createHubAuth(baseConfig, { fetchImpl: async () => { throw new Error('should not call hub'); } });
  const ok = await hub.authenticate({ req: req(), body: { code: 'ABCD1234' }, ip: '127.0.0.1' });
  assert.equal(ok.ok, true);
  assert.equal(ok.local, true);
  const denied = await hub.authenticate({ req: req(), body: { code: 'ABCD1234' }, ip: '47.76.173.254' });
  assert.equal(denied.ok, false);
  assert.equal(denied.status, 401);
  assert.equal(denied.error, 'learning_login_required');
});

test('missing cookie and invalid session require learning center login', async () => {
  const hub = createHubAuth(baseConfig, {
    fetchImpl: async () => new Response(JSON.stringify({ profile: null }), { status: 200 })
  });
  const noCookie = await hub.authenticate({ req: req(), body: {}, ip: '1.2.3.4' });
  assert.equal(noCookie.status, 401);
  assert.equal(noCookie.error, 'learning_login_required');
  const invalid = await hub.authenticate({ req: req('ais_session=' + 'a'.repeat(64)), body: {}, ip: '1.2.3.4' });
  assert.equal(invalid.status, 401);
  assert.equal(invalid.error, 'learning_login_required');
});

test('paid learning member passes, free member is rejected with 403', async () => {
  const calls = [];
  let canRead = true;
  const hub = createHubAuth(baseConfig, {
    fetchImpl: async (url, options) => {
      calls.push({ url, cookie: options.headers.cookie, learner: options.headers['X-Learner-Id'] });
      if (url.endsWith('/api/me')) {
        return new Response(JSON.stringify({ profile: { id: 'p-1', name: '张三', adminEligible: false } }), { status: 200 });
      }
      if (url.endsWith('/api/learning/access')) {
        return new Response(JSON.stringify({ tier: canRead ? 'paid' : 'free', canRead, canReadUnreleased: false, canEdit: false }), { status: 200 });
      }
      throw new Error('unexpected ' + url);
    }
  });
  const cookie = 'ais_session=' + 'b'.repeat(64);
  const allowed = await hub.authenticate({ req: req(cookie), body: {}, ip: '1.2.3.4' });
  assert.equal(allowed.ok, true);
  assert.equal(allowed.profile.name, '张三');
  assert.equal(calls[0].cookie, cookie);
  assert.equal(calls[1].learner, 'p-1');
  assert.equal(calls[1].cookie, cookie);
  canRead = false;
  const denied = await hub.authenticate({ req: req(cookie), body: {}, ip: '1.2.3.4' });
  assert.equal(denied.ok, false);
  assert.equal(denied.status, 403);
  assert.equal(denied.error, 'learning_access_required');
  assert.equal(denied.profile.name, '张三');
});

test('hub-verified adminEligible profile passes without a paid membership row', async () => {
  const hub = createHubAuth(baseConfig, {
    fetchImpl: async (url) => {
      if (url.endsWith('/api/me')) {
        return new Response(JSON.stringify({ profile: { id: 'admin-1', name: '测试用户', adminEligible: true } }), { status: 200 });
      }
      throw new Error('admin should not depend on learning membership access: ' + url);
    }
  });
  const cookie = 'ais_session=' + 'f'.repeat(64);
  const result = await hub.authenticate({ req: req(cookie), body: {}, ip: '1.2.3.4' });
  assert.equal(result.ok, true);
  assert.equal(result.profile.adminEligible, true);
  assert.equal(result.access.tier, 'admin');
  assert.equal(result.access.canRead, true);
});

test('hub failures fail closed', async () => {
  const cookie = 'ais_session=' + 'c'.repeat(64);
  const unreachable = createHubAuth(baseConfig, { fetchImpl: async () => { throw new Error('down'); } });
  const r1 = await unreachable.authenticate({ req: req(cookie), body: {}, ip: '1.2.3.4' });
  assert.equal(r1.status, 503);
  assert.equal(r1.error, 'learning_auth_unavailable');
  const badAccess = createHubAuth(baseConfig, {
    fetchImpl: async (url) => {
      if (url.endsWith('/api/me')) return new Response(JSON.stringify({ profile: { id: 'p', name: '李四' } }), { status: 200 });
      return new Response('{}', { status: 500 });
    }
  });
  const r2 = await badAccess.authenticate({ req: req(cookie), body: {}, ip: '1.2.3.4' });
  assert.equal(r2.ok, false);
  assert.equal(r2.error, 'learning_auth_unavailable');
});

test('mini-program profile login exchanges name and phone for a hub session and checks paid access', async () => {
  const calls = [];
  let paid = true;
  const hub = createHubAuth({
    ...baseConfig,
    miniprogram: { reviewName: '审核体验', reviewPhone: '13800138000' }
  }, {
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      if (url.endsWith('/api/profile')) {
        const body = JSON.parse(options.body);
        assert.equal(body.name, '张三');
        assert.equal(body.phone, '13800138001');
        assert.equal(body.consent, true);
        return new Response(JSON.stringify({ profile: { id: 'p-1', name: '张三' } }), {
          status: 200,
          headers: { 'set-cookie': 'ais_session=' + 'd'.repeat(64) + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=15552000; Secure' }
        });
      }
      if (url.endsWith('/api/me')) {
        return new Response(JSON.stringify({ profile: { id: 'p-1', name: '张三', adminEligible: false } }), { status: 200 });
      }
      if (url.endsWith('/api/learning/access')) {
        return new Response(JSON.stringify({ tier: paid ? 'paid' : 'free', canRead: paid, canEdit: false }), { status: 200 });
      }
      throw new Error('unexpected ' + url);
    }
  });
  const ok = await hub.loginWithProfile({ name: '张三', phone: '13800138001', consent: true });
  assert.equal(ok.ok, true);
  assert.equal(ok.profile.id, 'p-1');
  assert.equal(ok.access.tier, 'paid');
  assert.equal(calls[1].options.headers.cookie, 'ais_session=' + 'd'.repeat(64));
  assert.equal(calls[2].options.headers.cookie, 'ais_session=' + 'd'.repeat(64));
  assert.equal(calls[2].options.headers['X-Learner-Id'], 'p-1');

  paid = false;
  const denied = await hub.loginWithProfile({ name: '张三', phone: '13800138001', consent: true });
  assert.equal(denied.ok, false);
  assert.equal(denied.status, 403);
  assert.equal(denied.error, 'learning_access_required');
  assert.equal(denied.profile.name, '张三');

  const review = await hub.loginWithProfile({ name: '审核体验', phone: '13800138000', consent: true });
  assert.equal(review.ok, true);
  assert.equal(review.profile.id, 'review-tester');

  const invalidPhone = await hub.loginWithProfile({ name: '张三', phone: '123', consent: true });
  assert.equal(invalidPhone.error, 'invalid_phone');
  const noConsent = await hub.loginWithProfile({ name: '张三', phone: '13800138001', consent: false });
  assert.equal(noConsent.error, 'consent_required');
});

test('mini-program profile login passes hub mismatch message and fails closed on outage', async () => {
  const hub = createHubAuth(baseConfig, {
    fetchImpl: async () => new Response(JSON.stringify({ error: '姓名与手机号信息不匹配，请核对后重试' }), { status: 400 })
  });
  const mismatch = await hub.loginWithProfile({ name: '张三', phone: '13800138001', consent: true });
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.status, 401);
  assert.equal(mismatch.error, 'learning_login_failed');
  assert.match(mismatch.message, /不匹配/);
  const down = createHubAuth(baseConfig, { fetchImpl: async () => { throw new Error('down'); } });
  const unavailable = await down.loginWithProfile({ name: '张三', phone: '13800138001', consent: true });
  assert.equal(unavailable.ok, false);
  assert.equal(unavailable.error, 'learning_auth_unavailable');
});

test('token carries bound profile without leaking into verification', async () => {
  const { issueSessionToken, verifySessionToken } = await import('../src/session-token.mjs');
  const secret = 'x'.repeat(40);
  const { token } = issueSessionToken(secret, { sessionId: 'vc_abcdefgh', ttlMs: 1000, now: 1000, profile: { id: 'p-1', name: '张三' } });
  const claims = verifySessionToken(token, secret, { now: 1500 });
  assert.equal(claims.pid, 'p-1');
  assert.equal(claims.pname, '张三');
});
