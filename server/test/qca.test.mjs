import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createQcaBrain, policyDigest } from '../src/qca.mjs';

function makeRuntimeModule(dir) {
  const path = join(dir, 'fake-runtime.mjs');
  writeFileSync(path, `
export class QoderManagedRuntime {
  constructor(options) {
    this.options = options;
    this.baseUrl = 'https://qca.test/api/v1/cloud';
    globalThis.__qcaFakeRuntime = this;
  }
  async patSupplier() { return 'pat_test'; }
  async fetchImpl(url, options = {}) {
    const calls = globalThis.__qcaCalls;
    const path = new URL(url).pathname;
    calls.fetch.push({ path, method: options.method || 'GET', headers: options.headers || {}, body: options.body || '' });
    return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
  }
  async request(path, options = {}) {
    const calls = globalThis.__qcaCalls;
    calls.request.push({ path, method: options.method || 'GET', body: options.body || null, lastEventId: options.lastEventId || '' });
    if (path === '/agents/agent_test') {
      return Response.json({ id: 'agent_test', version: 3, model: { id: 'qfmodel', effort: 'medium', context_window: 200000 } });
    }
    if (path === '/sessions' && (options.method || 'POST') === 'POST') {
      calls.sessionCreate++;
      return Response.json({ id: 'sess_keep_1' });
    }
    if (path === '/sessions/sess_keep_1/events' && (options.method || 'POST') === 'POST') {
      calls.userEvents.push(typeof options.body === 'string' ? JSON.parse(options.body) : options.body);
      return Response.json({ ok: true });
    }
    if (path === '/sessions/sess_keep_1/events/stream') {
      calls.streams.push({ lastEventId: options.lastEventId || '' });
      const index = calls.streams.length;
      const events = index === 1
        ? [
            'id: e1\\nevent: agent.message\\ndata: {"content":[{"type":"text","text":"第一句。"}]}\\n\\n',
            'id: e2\\nevent: session.status_idle\\ndata: {"stop_reason":{"type":"end_turn"}}\\n\\n'
          ]
        : [
            'id: e3\\nevent: agent.message\\ndata: {"content":[{"type":"text","text":"第二句。"}]}\\n\\n',
            'id: e4\\nevent: session.status_idle\\ndata: {"stop_reason":{"type":"end_turn"}}\\n\\n'
          ];
      const stream = new ReadableStream({
        start(controller) {
          for (const item of events) controller.enqueue(new TextEncoder().encode(item));
          controller.close();
        }
      });
      return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } });
    }
    return Response.json({});
  }
}
`);
  const promptPath = join(dir, 'fake-prompt.mjs');
  writeFileSync(promptPath, `export function buildCurrentRequestPrompt(message, scoped) { const blocks = Object.entries(scoped || {}).map(([k, v]) => '[' + k + ']' + v + '[/' + k + ']'); return [...blocks, '[本轮请求]' + message].join('\\n'); }\n`);
  return { runtimeModulePath: path, promptModulePath: promptPath };
}

test('reuses one QCA session, restores deep model and keeps lastEventId', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'qca-session-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  globalThis.__qcaCalls = { fetch: [], request: [], streams: [], userEvents: [], sessionCreate: 0 };
  const paths = makeRuntimeModule(dir);
  const brain = createQcaBrain({
    agentId: 'agent_test', environmentId: 'env_test', pat: 'pat_test',
    runtimeModulePath: paths.runtimeModulePath, promptModulePath: paths.promptModulePath, timeoutMs: 1000,
    fastEnabled: true, fastModel: 'dfmodel', fastEffort: 'low', fastContextWindow: 200000
  });
  const digest = policyDigest(['persona', 'rules']);
  const first = await brain.answer({
    message: '第一句', context: { thread: '历史：星火计划' }, policyDigest: digest,
    simple: true, keepSession: true
  });
  assert.equal(first.text, '第一句。');
  assert.equal(first.sessionId, 'sess_keep_1');
  assert.equal(first.lastEventId, 'e2');
  const second = await brain.answer({
    message: '第二句', context: { thread: '历史：星火计划' }, policyDigest: digest,
    simple: false, sessionId: first.sessionId, lastEventId: first.lastEventId, keepSession: true
  });
  assert.equal(second.text, '第二句。');
  assert.equal(second.lastEventId, 'e4');
  assert.equal(globalThis.__qcaCalls.sessionCreate, 1);
  assert.equal(globalThis.__qcaCalls.userEvents.length, 2);
  assert.match(JSON.stringify(globalThis.__qcaCalls.userEvents[1]), /星火计划/);
  assert.deepEqual(globalThis.__qcaCalls.streams, [
    { lastEventId: '' },
    { lastEventId: 'e2' }
  ]);
  const patches = globalThis.__qcaCalls.fetch.filter(item => item.path.endsWith('/sessions/sess_keep_1'));
  assert.equal(patches.length, 2);
  assert.equal(JSON.parse(patches[0].body).agent.model.id, 'dfmodel');
  assert.equal(JSON.parse(patches[1].body).agent.model.id, 'qfmodel');
  assert.equal(JSON.parse(patches[1].body).agent.model.effort, 'medium');
  assert.equal(globalThis.__qcaCalls.fetch.some(item => item.path.endsWith('/archive')), false);
  await brain.closeSession('sess_keep_1', { cancel: true });
  assert.equal(globalThis.__qcaCalls.fetch.some(item => item.path.endsWith('/cancel')), true);
  assert.equal(globalThis.__qcaCalls.fetch.some(item => item.path.endsWith('/archive')), true);
});
