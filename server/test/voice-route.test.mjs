import test from 'node:test';
import assert from 'node:assert/strict';
import { needsQcaAgent } from '../src/voice-route.mjs';

test('routing sends simple chat to fast agent mode and complex requests to deep agent mode', () => {
  assert.equal(needsQcaAgent('你好呀'), false);
  assert.equal(needsQcaAgent('你是谁'), false);
  assert.equal(needsQcaAgent('今天天气怎么样'), false);
  assert.equal(needsQcaAgent('帮我详细分析一下流程管理方案'), true);
  assert.equal(needsQcaAgent('查一下我的报名成绩'), true);
  assert.equal(needsQcaAgent('写一个代码排查方案'), true);
  assert.equal(needsQcaAgent('讲得详细一点，给我完整步骤'), true);
});
