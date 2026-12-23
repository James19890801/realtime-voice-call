import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createIdentityContext } from '../src/identity-context.mjs';

test('identity context loads bounded verified profile memory and hides phone numbers', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'identity-context-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const storePath = join(dir, 'identity-context.json');
  writeFileSync(storePath, JSON.stringify({
    version: 1,
    profiles: {
      'p-1': { name: '王五', role: '付费学员', context: '学习中心记录：最近在学流程管理。\n联系手机 13800138000，请勿外泄。' }
    }
  }));
  const ctx = createIdentityContext({ storePath });
  const text = ctx.load({ id: 'p-1', name: '王五' });
  assert.match(text, /已验证本人/);
  assert.match(text, /最近在学流程管理/);
  assert.match(text, /付费学员/);
  assert.doesNotMatch(text, /13800138000/);
  assert.match(text, /手机号已隐藏/);
  assert.ok(text.length <= 2000);
  const missing = ctx.load({ id: 'p-unknown', name: '赵六' });
  assert.match(missing, /赵六/);
  assert.doesNotMatch(missing, /最近在学流程管理/);
});
