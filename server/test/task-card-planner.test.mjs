import test from 'node:test';
import assert from 'node:assert/strict';
import { createTaskCardPlanner } from '../src/task-card-planner.mjs';

const config = { chat: { endpoint: 'https://chat.test', apiKey: 'k', model: 'qwen-flash' }, visual: { model: 'qwen-flash', timeoutMs: 1000 } };
const mockFetch = (content, onCall = null) => async (url, init) => {
  if (onCall) onCall(init);
  return { ok: true, async json() { return { choices: [{ message: { content: JSON.stringify(content) } }] }; } };
};

test('query card keeps grounded fields, masks phone and drops invented/sensitive values', async () => {
  const content = {
    show: true, type: 'query', status: 'query_result', title: '报名记录查询', headline: '已查到 1 条 AI 私塾报名记录',
    fields: [
      { label: '姓名', value: '张三' },
      { label: '手机号', value: '13812345678' },
      { label: '课程', value: 'AI流程管理实战' },
      { label: '状态', value: '已开通' },
      { label: '报名编号', value: 'AIP-2026-0099' },
      { label: '编造金额', value: '9999元' },
      { label: '验证码', value: '123456' }
    ],
    materials: ['姓名和手机号', '课程学习进度报告'],
    receiptId: 'AIP-2026-0099',
    nextSteps: ['开课前留意提醒'],
    source: '学习中心报名接口'
  };
  const planner = createTaskCardPlanner({ config, fetchImpl: mockFetch(content) });
  const card = await planner({
    question: '帮我查一下我的报名记录',
    answer: '查到 1 条报名记录：姓名张三，手机号 13812345678，课程 AI流程管理实战，状态已开通，报名编号 AIP-2026-0099，办理材料：姓名和手机号。',
    toolUsed: true
  });
  assert.ok(card);
  assert.equal(card.status, 'query_result');
  assert.equal(card.type, 'query');
  assert.equal(card.receiptId, 'AIP-2026-0099');
  const phone = card.fields.find(f => f.label === '手机号');
  assert.equal(phone.value, '138****5678');
  assert.ok(!card.fields.some(f => f.label === '验证码'));
  assert.ok(!card.fields.some(f => f.label === '编造金额'));
  assert.deepEqual(card.materials, ['姓名和手机号']);
  assert.equal(card.source, '本次查询结果');
});

test('success is downgraded to pending without explicit success evidence, kept with receipt when confirmed', async () => {
  const successContent = {
    show: true, type: 'registration', status: 'success', title: 'AI私塾报名', headline: '报名成功',
    fields: [{ label: '课程', value: 'AI流程管理实战' }, { label: '学员', value: '张三' }],
    receiptId: 'REG-7788', materials: ['报名表'], nextSteps: ['等待开课通知'], source: '学习中心报名接口'
  };
  const p1 = createTaskCardPlanner({ config, fetchImpl: mockFetch(successContent) });
  const pending = await p1({
    question: '帮我报名 AI流程管理实战',
    answer: '已为你提交报名申请，还需要补充发票信息后确认。',
    toolUsed: true
  });
  assert.ok(pending);
  assert.equal(pending.status, 'pending');
  assert.equal(pending.receiptId, ''); // receipt not present in source

  const p2 = createTaskCardPlanner({ config, fetchImpl: mockFetch(successContent) });
  const ok = await p2({
    question: '帮我报名 AI流程管理实战',
    answer: '已报名成功！学员张三，课程 AI流程管理实战，报名回执编号 REG-7788，请等待开课通知。',
    toolUsed: true
  });
  assert.ok(ok);
  assert.equal(ok.status, 'success');
  assert.equal(ok.receiptId, 'REG-7788');
  assert.equal(ok.type, 'registration');
});

test('does not call the model for advice-only or non-task turns and respects show:false', async () => {
  let calls = 0;
  const planner = createTaskCardPlanner({ config, fetchImpl: mockFetch({ show: true }, () => { calls++; }) });
  const advice = await planner({ question: '报名流程怎么设计比较合理？', answer: '一般建议先填写资料、再审核、最后确认。' });
  assert.equal(advice, null);
  assert.equal(calls, 0);
  const chat = await planner({ question: '老板怎么推广AI？', answer: '建议用战略屋统筹推进。' });
  assert.equal(chat, null);
  assert.equal(calls, 0);
  const hidden = await planner({ question: '帮我查一下我的报名记录', answer: '已查到：张三，AI流程管理实战。', toolUsed: true });
  assert.equal(hidden, null);
  assert.equal(calls, 1);
});

test('failed status is kept only when failure is explicit', async () => {
  const content = {
    show: true, type: 'query', status: 'failed', title: '证书查询', headline: '未查到证书记录',
    fields: [], materials: [], source: '证书查询接口'
  };
  const p = createTaskCardPlanner({ config, fetchImpl: mockFetch(content) });
  const failed = await p({ question: '帮我查一下我的证书', answer: '没有查到证书记录，可能尚未生成或信息不匹配。', toolUsed: true });
  assert.ok(failed);
  assert.equal(failed.status, 'failed');
});


test('pending card explains what is still needed without claiming completion', async () => {
  const content = {
    show: true, type: 'registration', status: 'success', title: '预约下一期课程', headline: '还需要确认班次和手机号',
    fields: [{ label: '待确认', value: '班次与手机号' }], materials: [], nextSteps: ['补充班次和手机号后再预约'], source: '本次查询结果'
  };
  const planner = createTaskCardPlanner({ config, fetchImpl: mockFetch(content) });
  const card = await planner({
    question: '帮我预约下一期课程',
    answer: '目前还不能直接预约，需要先确认班次和你的手机号，请补充后再办理。',
    toolUsed: true
  });
  assert.ok(card);
  assert.equal(card.status, 'pending');
  assert.equal(card.receiptId, '');
  assert.ok(card.nextSteps.length >= 1);
});
