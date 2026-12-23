import test from 'node:test';
import assert from 'node:assert/strict';
import { extractConcepts, withConceptMetadata } from '../src/glossary.mjs';

test('extracts longest non-overlapping concept and returns a definition', () => {
  const { segments, concepts } = extractConcepts('AI Agent 不是普通聊天，它还能做工具调用。');
  assert.deepEqual(concepts.map((item) => item.id), ['ai-agent', 'function-calling']);
  assert.equal(concepts[0].term, 'AI Agent');
  assert.match(concepts[0].definition, /自主规划步骤/);
  assert.match(concepts[1].term, /工具调用/);
  assert.equal(segments.map((item) => item.text).join(''), 'AI Agent 不是普通聊天，它还能做工具调用。');
  assert.equal(segments.filter((item) => item.type === 'concept').length, 2);
});

test('does not match ascii terms inside longer words or highlight unrelated text', () => {
  const { concepts, segments } = extractConcepts('storage 和 marginal 不是 RAG。');
  assert.deepEqual(concepts.map((item) => item.id), ['rag']);
  assert.equal(segments.filter((item) => item.type === 'concept')[0].text, 'RAG');
});

test('limits concepts and preserves original text in metadata payload', () => {
  const text = 'AI Agent 基于大模型，用 RAG 和 MCP 连接知识库与工具。这里继续补充足够长的说明文字，让回复超过一百字以验证最多返回四个概念，同时保持原文完全不变，方便知识库检索和后续复盘，也确保用户仍然能顺畅阅读整段口语化内容。';
  const payload = withConceptMetadata({ type: 'assistant_text', text, final: true });
  assert.equal(payload.text, text);
  assert.ok(payload.concepts.length <= 4);
  assert.equal(payload.conceptSchemaVersion, 1);
  assert.equal(payload.concepts[0].sourceType, 'curated_course');
  assert.deepEqual(payload.segments.map((item) => item.text).join(''), text);
  assert.ok(payload.concepts.some((item) => item.id === 'ai-agent'));
  assert.ok(payload.concepts.some((item) => item.id === 'rag'));
});

test('payload without concepts stays untouched', () => {
  const payload = { type: 'assistant_text', text: '你好，今天想聊什么？', final: true };
  assert.equal(withConceptMetadata(payload), payload);
});
