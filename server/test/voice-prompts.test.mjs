import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizePersonaForVoice, buildVoiceVisualRules, detectRedirectOrRefusal } from '../src/voice-prompts.mjs';

test('voice persona strips WeChat redirects and group rules', () => {
  const raw = '# 人设\n- 微信渠道中你叫“小詹”。\n- 遇到需要本人判断或确认的问题，引导对方联系本人，不主动附带电话。\n## 微信互动与回复约定（2026-09-08）\n- 群聊必须回复\n## 公开资料\n- 专家';
  const cleaned = sanitizePersonaForVoice(raw);
  assert.ok(!cleaned.includes('引导对方联系本人'));
  assert.ok(!cleaned.includes('群聊必须回复'));
  assert.ok(cleaned.includes('小詹'));
  assert.ok(cleaned.includes('专家'));
  assert.ok(cleaned.includes('需要本人确认'));
});

test('visual directive and refusal detector cover the reported failure', () => {
  const rules = buildVoiceVisualRules('基础规则');
  assert.ok(rules.includes('全息画布'));
  assert.ok(rules.includes('画不了图'));
  assert.equal(detectRedirectOrRefusal('这个我画不了图，你去微信找小詹吧'), '画不了图');
  assert.equal(detectRedirectOrRefusal('你可以在微信里找我'), '微信里找我');
  assert.equal(detectRedirectOrRefusal('不是，我刚才没画图呢'), '刚才没画图');
  assert.equal(detectRedirectOrRefusal('先梳理事件日志，再构建流程模型。'), '');
});
