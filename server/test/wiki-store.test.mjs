import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PersonalWikiStore } from '../src/wiki-store.mjs';

function seed(file) {
  writeFileSync(file, JSON.stringify({
    version: 1,
    profiles: {
      'profile-a': { name: '用户A', wechatSenderId: 'wx_a', context: 'A' },
      'profile-b': { name: '用户B', wechatSenderId: 'wx_b', context: 'B' }
    }
  }));
}

test('persists conversations and wiki on the existing person record, isolated per profile', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'voice-wiki-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'identity-context.json');
  seed(file);
  const store = new PersonalWikiStore({ path: file, now: () => 1_700_000_000_000, config: { wiki: { disableLlm: true } } });
  const transcript = [
    { role: 'user', content: '我下周三要发布星火计划，手机 13800138000 先别外泄。' },
    { role: 'assistant', content: '好的，先按三步推进。' }
  ];
  const conversationId = store.saveConversation({ profileId: 'profile-a', sessionId: 'vc_test_a', transcript });
  assert.ok(conversationId);
  await store.distill({ profileId: 'profile-a', sessionId: 'vc_test_a', conversationId, transcript });
  const ctxA = store.buildContext('profile-a');
  assert.match(ctxA, /个人 Wiki 记忆/);
  assert.match(ctxA, /星火计划/);
  assert.doesNotMatch(ctxA, /13800138000/);
  assert.equal(store.buildContext('profile-b'), '');
  const data = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(data.profiles['profile-a'].conversations.length, 1);
  assert.ok(data.profiles['profile-a'].wiki.pages.length >= 1);
  assert.equal(data.profiles['profile-b'].conversations, undefined);
  assert.equal(data.profiles['profile-b'].wechatSenderId, 'wx_b');
  store.close();
});

test('distills structured wiki pages into the same existing profile record', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'voice-wiki-llm-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'identity-context.json');
  seed(file);
  let captured = null;
  const fetchImpl = async (url, options) => {
    captured = JSON.parse(options.body);
    return {
      ok: true,
      async json() {
        return { choices: [{ message: { content: JSON.stringify({ summary: '用户准备发布星火计划', pages: [{ title: '星火计划', content: '用户下周三发布星火计划，关注流程整理。', tags: ['项目'] }] }) } }] };
      }
    };
  };
  const store = new PersonalWikiStore({ path: file, now: () => 1_700_000_000_000, config: { chat: { endpoint: 'https://chat.test', apiKey: 'k', model: 'qwen-plus' } }, fetchImpl });
  const transcript = [{ role: 'user', content: '我准备下周三发布星火计划' }];
  const conversationId = store.saveConversation({ profileId: 'profile-a', sessionId: 'vc_test_b', transcript });
  await store.distill({ profileId: 'profile-a', sessionId: 'vc_test_b', conversationId, transcript });
  assert.equal(captured.model, 'qwen-plus');
  assert.match(store.buildContext('profile-a'), /星火计划：用户下周三发布星火计划/);
  const data = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(data.profiles['profile-a'].conversations[0].summary, '用户准备发布星火计划');
  assert.equal(data.profiles['profile-a'].wiki.pages[0].title, '星火计划');
  store.close();
});
