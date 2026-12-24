import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createVisualPlanner, classifyVisualIntent, shortlistTemplates } from '../src/visual-planner.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cases = JSON.parse(readFileSync(join(root, 'test/fixtures/visual-intent-cases.json'), 'utf8'));
const config = { chat: { endpoint: 'https://chat.test', apiKey: 'k', model: 'qwen-flash' }, visual: { model: 'qwen-flash', timeoutMs: 4500 } };
const matchPat = (id, pat) => pat.endsWith('*') ? id.startsWith(pat.slice(0, -1)) : id === pat;

test('Antigravity intent cases: classifier and candidate shortlist', () => {
  assert.ok(cases.length >= 20);
  for (const c of cases) {
    if (['keep', 'none'].includes(c.expectedIntent)) continue;
    const intent = classifyVisualIntent(c.question, c.answer);
    const expectedIntent = c.expectedIntent === 'comparison' ? 'matrix' : c.expectedIntent;
    assert.equal(intent.id, expectedIntent, `${c.id}: ${c.question}`);
    const ids = shortlistTemplates(c.question, c.answer, '', '', { intent }).map(t => t.id);
    assert.ok(ids.some(id => c.expectedTemplates.some(p => matchPat(id, p))), `${c.id} missing expected ${c.expectedTemplates} in ${ids.slice(0, 8)}`);
    for (const pat of c.forbiddenTemplates) {
      assert.ok(!ids.some(id => matchPat(id, pat)), `${c.id} forbidden ${pat} present`);
    }
  }
});

test('Antigravity keep/none cases: keep current, do not switch to flow, no chart for off-topic chat', async () => {
  const current = {
    template: 'flow_h4', kind: 'flow', kindLabel: '流程步骤', title: 'AI 推广路径',
    items: [{ label: '战略共识' }, { label: '场景试点' }, { label: '标杆复制' }, { label: '机制保障' }],
    path: ['AI 推广路径'], rootTitle: 'AI 推广路径'
  };
  // c23: user complains text too dense and says DO NOT switch to flowchart; must keep current type and just simplify.
  const wrong = { action: 'update', template: 'swimlane_role', title: '重新画成流程图', kindLabel: '流程图', roles: [{ id: 'r1', label: '部门', type: 'human' }], phases: [{ id: 'p1', label: '阶段' }], items: [{ id: 's1', role: 'r1', stage: 'p1', label: '试点' }] };
  const p1 = createVisualPlanner({ config, fetchImpl: async () => ({ ok: true, async json() { return { choices: [{ message: { content: JSON.stringify(wrong) } }] }; } }) });
  const c23 = cases.find(c => c.id === 'c23');
  const keepType = await p1({ question: c23.question, answer: '好的，保留当前图型，只把节点文字精简一下。', currentVisual: current });
  assert.ok(keepType);
  assert.equal(keepType.template, 'flow_h4');
  assert.notEqual(keepType.template, 'swimlane_role');
  assert.equal(keepType.action, 'update');

  // c22: follow-up question about the existing diagram keeps it (model returns keep).
  const p2 = createVisualPlanner({ config, fetchImpl: async () => ({ ok: true, async json() { return { choices: [{ message: { content: JSON.stringify({ action: 'keep', template: 'none' }) } }] }; } }) });
  const c22 = cases.find(c => c.id === 'c22');
  const keep = await p2({ question: c22.question, answer: '优先挑痛点高频、负责人愿意投入、数据基础好的团队。', currentVisual: current });
  assert.equal(keep.kind, 'none');
  assert.equal(keep.keep, true);

  // c24: switching to a casual movie topic draws nothing (current canvas is cleared by the session).
  const c24 = cases.find(c => c.id === 'c24');
  let called = 0;
  const p3 = createVisualPlanner({ config, fetchImpl: async () => { called++; throw new Error('should_not_call_model'); } });
  const none = await p3({ question: c24.question, answer: '可以看看《星际穿越》或《盗梦空间》。' });
  assert.equal(called, 0);
  assert.equal(none.kind, 'none');
});
