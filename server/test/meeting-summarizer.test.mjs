import test from 'node:test';
import assert from 'node:assert/strict';
import { createMeetingSummarizer, minutesToMarkdown } from '../src/meeting-summarizer.mjs';

const config = { chat: { endpoint: 'https://chat.test', apiKey: 'k', model: 'qwen-flash' } };
const mockFetch = (content) => async () => ({ ok: true, async json() { return { choices: [{ message: { content: JSON.stringify(content) } }] }; } });

test('meeting summary keeps grounded todos/metrics/quotes and builds markdown', async () => {
  const content = {
    topic: 'AI 客服项目周会',
    conclusions: ['先试点一个高频场景', '下周完成知识库清洗'],
    todos: [
      { item: '整理客服问答清单', owner: '张三', due: '周五' },
      { item: '联系供应商', owner: '编造的人', due: '下周' }
    ],
    risks: ['客户数据授权未确认'],
    metrics: [{ label: '试点周期', value: '30天' }, { label: '虚构数字', value: '999%' }],
    quotes: ['先用 30 天跑一个高频场景', '这句话原文里没有']
  };
  const summarizer = createMeetingSummarizer({ config, fetchImpl: mockFetch(content) });
  const result = await summarizer({
    segments: [
      { seq: 1, at: 1000, text: '张三说这周先把客服问答清单整理出来，周五给。' },
      { seq: 2, at: 2000, text: '先用 30 天跑一个高频场景，再决定扩不扩；客户数据授权还没确认。' }
    ],
    startedAt: 1000, endedAt: 3000
  });
  assert.equal(result.degraded, false);
  assert.equal(result.minutes.topic, 'AI 客服项目周会');
  assert.deepEqual(result.minutes.metrics.map(m => m.value), ['30天']);
  assert.deepEqual(result.minutes.todos.map(t => t.item), ['整理客服问答清单', '联系供应商']);
  assert.equal(result.minutes.todos[1].owner, '');
  assert.deepEqual(result.minutes.quotes, ['先用 30 天跑一个高频场景']);
  assert.match(result.markdown, /会议纪要|AI 客服项目周会/);
  assert.match(minutesToMarkdown(result.minutes), /待办事项/);
});

test('meeting summary falls back to quotes without inventing when model fails', async () => {
  const summarizer = createMeetingSummarizer({
    config,
    fetchImpl: async () => ({ ok: false, status: 500, async json() { return {}; } })
  });
  const result = await summarizer({
    segments: [{ seq: 1, at: 1000, text: '今天确认两件事：先做流程，再补数据。' }],
    startedAt: 1000, endedAt: 2000
  });
  assert.equal(result.degraded, true);
  assert.deepEqual(result.minutes.conclusions, []);
  assert.equal(result.minutes.quotes[0], '今天确认两件事：先做流程，再补数据。');
  assert.match(result.markdown, /AI 生成/);
});
