import test from 'node:test';
import assert from 'node:assert/strict';
import { VoiceCallLiveSession } from '../src/live-session.mjs';
import { FakeWs, sessionConfig, sleep } from './helpers.mjs';
import { EventEmitter } from 'node:events';

class FakeUpstream extends EventEmitter {
  constructor() { super(); this.readyState = 0; this.sent = []; }
  send(data) { this.sent.push(typeof data === 'string' ? JSON.parse(data) : data); }
  close() { this.readyState = 3; }
}
async function waitFor(fn, timeoutMs = 1500) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) { if (fn()) return true; await sleep(10); }
  return fn();
}

test('listen mode records meeting segments silently and produces minutes plus visual on finish', async () => {
  const client = new FakeWs();
  let upstream = null;
  const visualCalls = [];
  const config = sessionConfig({
    voiceEngine: 'live',
    live: { enabled: true, url: 'wss://example.invalid/live', frontModel: 'qwen-audio-4.0-realtime-preview', voice: 'wulong' },
    tts: { endpoint: 'https://example.invalid/tts', apiKey: 'key', ownerVoice: 'voice', timeoutMs: 5000 },
    summarizeMeeting: async ({ segments }) => ({
      minutes: { topic: '项目周会', conclusions: ['先试点一个场景'], todos: [{ item: '整理清单', owner: '', due: '' }], risks: [], metrics: [], quotes: [segments[0].text] },
      markdown: '# 项目周会\n\n## 核心结论\n- 先试点一个场景', degraded: false
    }),
    planVisual: async (req) => {
      visualCalls.push(req);
      return { kind: 'concept', kindLabel: '概念图', title: '项目周会', template: 'concept_map3', slots: { title: '项目周会', items: [{ label: '先试点一个场景' }] } };
    }
  });
  const session = new VoiceCallLiveSession({
    ws: client, config, sessionId: 'vc_listen_test', ip: '127.0.0.1', metrics: null, logger: () => {},
    deps: { LiveWebSocket: class extends FakeUpstream { constructor(u, o) { super(u, o); upstream = this; } } }
  });
  const started = session.start();
  upstream.readyState = 1;
  upstream.emit('open');
  await sleep(5);
  upstream.emit('message', JSON.stringify({ type: 'session.updated', session: { model: 'qwen-audio-4.0-realtime-preview', voice: 'wulong' } }));
  await started;
  session.onClientMessage(JSON.stringify({ type: 'start', mode: 'listen' }));
  assert.equal(session.callMode, 'listen');
  assert.equal(client.json('audio_start').length, 0);
  upstream.emit('message', JSON.stringify({ type: 'session.input_transcript.delta', delta: '今天先确认试点一个场景。' }));
  await sleep(760);
  assert.equal(client.json('meeting_segment').length, 1);
  assert.equal(client.json('meeting_segment')[0].text, '今天先确认试点一个场景。');
  assert.equal(client.binary.length, 0);
  // Assistant audio/text from upstream must be dropped in listen mode
  upstream.emit('message', JSON.stringify({ type: 'session.output_transcript.delta', delta: '小詹不该在旁听模式说话。' }));
  upstream.emit('message', JSON.stringify({ type: 'session.output_audio.delta', delta: Buffer.alloc(1920, 5000).toString('base64') }));
  await sleep(30);
  assert.equal(client.json('assistant_text').length, 0);
  assert.equal(client.binary.length, 0);
  // Pause drops segments until resumed
  session.onClientMessage(JSON.stringify({ type: 'listen_control', action: 'pause' }));
  upstream.emit('message', JSON.stringify({ type: 'session.input_transcript.delta', delta: '暂停期间的发言。' }));
  await sleep(720);
  assert.equal(client.json('meeting_segment').length, 1);
  session.onClientMessage(JSON.stringify({ type: 'listen_control', action: 'resume' }));
  session.onClientMessage(JSON.stringify({ type: 'listen_control', action: 'finish' }));
  assert.equal(await waitFor(() => client.json('meeting_summary').length === 1, 1500), true);
  const summary = client.json('meeting_summary')[0];
  assert.equal(summary.minutes.topic, '项目周会');
  assert.equal(summary.degraded, false);
  assert.equal(await waitFor(() => client.json('visual_payload').some(v => v.visual.template === 'concept_map3'), 1500), true);
  assert.ok(visualCalls.length >= 1);
  assert.ok(client.json('visual_payload')[0].visual.kind === 'topic');
  session.close('test_done');
});

test('cascade listen mode captures ASR segments silently and summarizes on finish', async () => {
  const { VoiceCallSession } = await import('../src/call-session.mjs');
  const { FakeAsr } = await import('./helpers.mjs');
  const ws = new FakeWs();
  const asr = new FakeAsr();
  const ttsCalls = [];
  const config = sessionConfig({
    qcaBrain: { answer: async () => ({ text: '不该在旁听模式调用 QCA。' }) },
    summarizeMeeting: async ({ segments }) => ({
      minutes: { topic: '旁听会', conclusions: [segments[0].text], todos: [], risks: [], metrics: [], quotes: [] },
      markdown: '# 旁听会\n\n## 核心结论\n- ' + segments[0].text, degraded: false
    }),
    planVisual: async () => ({ kind: 'concept', kindLabel: '概念图', title: '旁听会', template: 'concept_map3', slots: { title: '旁听会', items: [{ label: '议题' }] } })
  });
  let qcaCalls = 0;
  config.qcaBrain.answer = async () => { qcaCalls++; return { text: '不该调用' }; };
  const session = new VoiceCallSession({
    ws, config, sessionId: 'vc_listen_cascade', ip: '127.0.0.1', metrics: { record() {} },
    now: Date.now, profile: null, aiproContext: null,
    deps: { createAsr: () => asr, streamTts: async () => { ttsCalls.push(1); return { bytes: 0, chunks: 0 }; }, speechRequest: () => ({ model: 'stub', input: {} }) }
  });
  await session.start();
  session.onClientMessage(JSON.stringify({ type: 'start', mode: 'listen' }));
  assert.equal(session.callMode, 'listen');
  asr.emit('final', { text: '今天讨论新员工入职流程。' });
  await sleep(30);
  assert.equal(ws.json('meeting_segment').length, 1);
  assert.equal(ws.json('audio_start').length, 0);
  assert.equal(qcaCalls, 0);
  assert.equal(ttsCalls.length, 0);
  session.onClientMessage(JSON.stringify({ type: 'listen_control', action: 'finish' }));
  assert.equal(await waitFor(() => ws.json('meeting_summary').length === 1, 1200), true);
  assert.equal(ws.json('meeting_summary')[0].minutes.topic, '旁听会');
  assert.equal(await waitFor(() => ws.json('visual_payload').some(v => v.visual.template === 'concept_map3'), 1200), true);
  session.close('test_done');
});
