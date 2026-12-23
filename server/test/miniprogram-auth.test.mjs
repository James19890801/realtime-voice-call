import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMiniProgramAuth } from '../src/miniprogram-auth.mjs';

test('bind code issues device token bound to verified learning profile', () => {
  const dir = mkdtempSync(join(tmpdir(), 'voice-call-mp-'));
  let now = 10_000;
  const auth = createMiniProgramAuth({ miniprogram: { bindTtlMs: 60_000, grantTtlMs: 120_000 } }, {
    now: () => now, storePath: join(dir, 'mp.sqlite')
  });
  try {
    assert.equal(auth.enabled, true);
    const noToken = auth.authenticate({});
    assert.equal(noToken.ok, false);
    assert.equal(noToken.error, 'miniprogram_bind_required');
    const issued = auth.issueBindCode({ id: 'profile-1', name: '张三' });
    assert.equal(issued.ok, true);
    assert.match(issued.code, /^\d{6}$/);
    const wrong = auth.authenticate({ bindCode: issued.code === '000000' ? '111111' : '000000' });
    assert.equal(wrong.ok, false);
    assert.equal(wrong.error, 'miniprogram_bind_invalid');
    const ok = auth.authenticate({ bindCode: issued.code });
    assert.equal(ok.ok, true);
    assert.equal(ok.profile.id, 'profile-1');
    assert.equal(ok.profile.name, '张三');
    assert.ok(ok.deviceToken.length >= 24);
    // one-time code cannot be reused
    const reuse = auth.authenticate({ bindCode: issued.code });
    assert.equal(reuse.ok, false);
    // device token works repeatedly without re-binding
    const again = auth.authenticate({ deviceToken: ok.deviceToken });
    assert.equal(again.ok, true);
    assert.equal(again.profile.id, 'profile-1');
    // unknown token is rejected
    const bad = auth.authenticate({ deviceToken: 'x'.repeat(32) });
    assert.equal(bad.ok, false);
    assert.equal(bad.error, 'miniprogram_bind_required');
    // grant expires and requires re-binding
    now += 130_000;
    const expired = auth.authenticate({ deviceToken: ok.deviceToken });
    assert.equal(expired.ok, false);
    assert.equal(expired.error, 'learning_access_expired');
  } finally {
    auth.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('bind code expiry and invalid input fail closed', () => {
  const dir = mkdtempSync(join(tmpdir(), 'voice-call-mp-'));
  let now = 50_000;
  const auth = createMiniProgramAuth({ miniprogram: { bindTtlMs: 1000, grantTtlMs: 120_000 } }, {
    now: () => now, storePath: join(dir, 'mp.sqlite')
  });
  try {
    const issued = auth.issueBindCode({ id: 'p2', name: '李四' });
    now += 2000;
    const expired = auth.authenticate({ bindCode: issued.code });
    assert.equal(expired.ok, false);
    assert.equal(expired.error, 'miniprogram_bind_invalid');
    const bad = auth.authenticate({ bindCode: '12345' });
    assert.equal(bad.ok, false);
    assert.equal(bad.error, 'miniprogram_bind_invalid');
  } finally {
    auth.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('review bind code is reusable for reviewer testing', () => {
  const dir = mkdtempSync(join(tmpdir(), 'voice-call-mp-'));
  const auth = createMiniProgramAuth({ miniprogram: { reviewBindCode: '654321', grantTtlMs: 120_000 } }, {
    storePath: join(dir, 'mp.sqlite')
  });
  try {
    const first = auth.authenticate({ bindCode: '654321' });
    assert.equal(first.ok, true);
    assert.equal(first.profile.id, 'review-tester');
    assert.ok(first.deviceToken.length >= 24);
    const second = auth.authenticate({ bindCode: '654321' });
    assert.equal(second.ok, true);
    const again = auth.authenticate({ deviceToken: first.deviceToken });
    assert.equal(again.ok, true);
    assert.equal(again.profile.name, '审核体验');
  } finally {
    auth.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('disabled mini-program stays closed', () => {
  const dir = mkdtempSync(join(tmpdir(), 'voice-call-mp-'));
  const auth = createMiniProgramAuth({ miniprogram: { enabled: false } }, { storePath: join(dir, 'mp.sqlite') });
  try {
    assert.equal(auth.enabled, false);
    const result = auth.authenticate({ bindCode: '123456' });
    assert.equal(result.ok, false);
    assert.equal(result.error, 'miniprogram_not_configured');
    const code = auth.issueBindCode({ id: 'p1', name: 'x' });
    assert.equal(code.ok, false);
  } finally {
    auth.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
