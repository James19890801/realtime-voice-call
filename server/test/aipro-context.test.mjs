import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHmac } from 'node:crypto';
import { createAiproContext } from '../src/aipro-context.mjs';

test('creates short-lived verified capability for linked profile', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'aipro-context-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const keyFile = join(dir, 'key');
  const key = 'k'.repeat(48);
  writeFileSync(keyFile, key + '\n');
  const config = { aiproAuth: { enabled: true, keyFile, baseUrl: 'https://your-domain.example', superadminIds: ['owner_demo'], readerIds: ['reader_demo'] } };
  const identityContext = { resolve: () => ({ wechatSenderId: 'owner_demo', principalRole: 'superadmin' }) };
  const ctx = createAiproContext({ id: 'p-1', name: '测试用户' }, config, identityContext, { now: () => 1000 });
  assert.ok(ctx);
  assert.equal(ctx.principal.senderId, 'owner_demo');
  assert.equal(ctx.principal.role, 'superadmin');
  assert.equal(ctx.environmentVariables.AIPRO_BASE_URL, 'https://your-domain.example');
  assert.match(ctx.environmentVariables.AIPRO_CAPABILITY, /^aipro1\./);
  const [prefix, payload, signature] = ctx.environmentVariables.AIPRO_CAPABILITY.split('.');
  assert.equal(signature, createHmac('sha256', key).update(prefix + '.' + payload).digest('base64url'));
  const claims = JSON.parse(Buffer.from(payload, 'base64url').toString());
  assert.equal(claims.sub, 'owner_demo');
  assert.equal(claims.chat_id, 'wechat:user:owner_demo');
  assert.equal(claims.exp - claims.iat, 900);
});

test('returns null without a linked verified WeChat identity', () => {
  const config = { aiproAuth: { enabled: true, keyFile: '/nonexistent', baseUrl: 'https://your-domain.example' } };
  const ctx = createAiproContext({ id: 'p-2', name: '普通学员' }, config, { resolve: () => ({ wechatSenderId: '' }) });
  assert.equal(ctx, null);
});
