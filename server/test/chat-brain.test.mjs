import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig, validateRuntimeConfig } from '../src/config.mjs';
import { createChatBrain } from '../src/chat-brain.mjs';

test('share example config validates in local live mode with chat fallback', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'voice-call-share-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'config.json'), JSON.stringify({
    voiceEngine: 'live',
    auth: { required: false, allowAccessCodeLoopback: true },
    qca: { enabled: false },
    tts: {},
    live: {}
  }));
  writeFileSync(join(dir, 'prompts.md'), '');
  const config = loadConfig({
    env: {
      VOICE_CALL_CONFIG: join(dir, 'config.json'),
      DASHSCOPE_API_KEY: 'test-key',
      VOICE_CALL_SESSION_SECRET: 's'.repeat(40),
      VOICE_CALL_ACCESS_CODE: '123456'
    },
    configPath: join(dir, 'config.json')
  });
  assert.deepEqual(validateRuntimeConfig(config), []);
  assert.equal(config.qca.enabled, false);
});

test('chat fallback implements the brain answer interface', async () => {
  let seen = null;
  const brain = createChatBrain({
    chat: { endpoint: 'https://example.invalid/chat', apiKey: 'k', model: 'qwen-plus', timeoutMs: 1000 }
  }, {
    fetchImpl: async (url, init) => {
      seen = { url, body: JSON.parse(init.body) };
      return { ok: true, status: 200, async json() { return { choices: [{ message: { content: '这是兜底回答。' } }] }; } };
    }
  });
  const deltas = [];
  const result = await brain.answer({
    message: '介绍一下自己',
    context: { persona: '通用人设', rules: '简短回答', profile: '', thread: '' },
    onText: (text) => deltas.push(text)
  });
  assert.equal(result.text, '这是兜底回答。');
  assert.deepEqual(deltas, ['这是兜底回答。']);
  assert.equal(seen.body.model, 'qwen-plus');
  assert.match(seen.body.messages[0].content, /通用人设/);
  assert.equal(typeof brain.closeSession, 'function');
});
