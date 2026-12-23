import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { VoiceCallLiveSession } from '../src/live-session.mjs';
import { FakeWs, sessionConfig, sleep } from './helpers.mjs';

class FakeUpstream extends EventEmitter {
  constructor(url, options) {
    super();
    this.url = url;
    this.options = options;
    this.readyState = 0;
    this.sent = [];
  }
  send(data) { this.sent.push(typeof data === 'string' ? JSON.parse(data) : data); }
  close() { this.readyState = 3; }
}

function makeSession(t, clock = null) {
  const client = new FakeWs();
  let upstream = null;
  const qca = [];
  const config = sessionConfig({
    voiceEngine: 'live',
    live: { enabled: true, url: 'wss://example.invalid/live', frontModel: 'qwen-audio-4.0-realtime-preview', voice: 'wulong' },
    tts: { endpoint: 'https://example.invalid/tts', apiKey: 'key', ownerVoice: 'voice', timeoutMs: 5000 },
    qcaBrain: { answer: async (request) => { qca.push(request); return { text: '目前报名 7 人。' }; } }
  });
  const session = new VoiceCallLiveSession({
    ws: client, config, sessionId: 'vc_live_test', ip: '127.0.0.1',
    metrics: null, logger: () => {}, now: clock ? () => clock.now : Date.now,
    profile: { id: 'p-owner', name: '测试用户' },
    aiproContext: {
      environmentVariables: { AIPRO_BASE_URL: 'https://your-domain.example', AIPRO_CAPABILITY: 'tok', AIPRO_MESSAGE_ID: 'm1' },
      principal: { channel: 'wechat', senderId: 'owner_demo', role: 'superadmin' }
    },
    deps: {
      LiveWebSocket: class extends FakeUpstream { constructor(url, opts) { super(url, opts); upstream = this; } },
      loadProfileContext: async () => '[已验证本人] 姓名：测试用户。'
    }
  });
  return { session, client, qca, getUpstream: () => upstream };
}

test('Live session proxies audio, transcripts and tool calls', async (t) => {
  const { session, client, qca, getUpstream } = makeSession(t);
  const started = session.start();
  const upstream = getUpstream();
  upstream.readyState = 1;
  upstream.emit('open');
  await sleep(5);
  const update = upstream.sent.find(item => item.type === 'session.update');
  assert.ok(update);
  assert.equal(update.session.model, 'qwen-audio-4.0-realtime-preview');
  assert.equal(update.session.voice, 'wulong');
  assert.equal(update.session.turn_detection.type, 'duplex');
  assert.equal(update.session.tools[0].name, 'ask_aipro');
  assert.match(update.session.instructions, /测试用户/);
  upstream.emit('message', JSON.stringify({ type: 'session.updated', session: { model: update.session.model } }));
  await started;
  assert.equal(client.json('ready').length, 1);
  session.onClientMessage(JSON.stringify({ type: 'start', greet: false }));

  session.onAudio(Buffer.alloc(1280, 1));
  assert.equal(upstream.sent.filter(item => item.type === 'session.input_audio.append').length, 1);

  upstream.emit('message', JSON.stringify({ type: 'session.input_transcript.delta', delta: '帮我查一下报名人数' }));
  assert.equal(client.json('user_transcript_partial').length, 1);
  assert.equal(await waitFor(() => client.json('user_transcript').length === 1), true);

  upstream.emit('message', JSON.stringify({ type: 'session.output_transcript.delta', delta: '我看一下。' }));
  assert.ok(client.json('assistant_text').some(item => item.final === false));
  upstream.emit('message', JSON.stringify({ type: 'session.output_audio.delta', delta: Buffer.alloc(1280, 2).toString('base64') }));
  assert.equal(client.json('audio_start').length, 1);
  assert.equal(client.binary.length, 1);

  const upstreamAudioBefore = upstream.sent.filter(item => item.type === 'session.input_audio.append').length;
  session.onAudio(Buffer.alloc(1280, 1));
  assert.equal(upstream.sent.filter(item => item.type === 'session.input_audio.append').length, upstreamAudioBefore);

  const call = { type: 'session.event', event: { type: 'response.output_item.added', item: { type: 'function_call', name: 'ask_aipro', call_id: 'call_1', arguments: '{"question":"查一下当前报名人数"}' } } };
  upstream.emit('message', JSON.stringify(call));
  upstream.emit('message', JSON.stringify(call));
  assert.equal(await waitFor(() => upstream.sent.some(item => item.type === 'session.item.create' && item.item?.type === 'function_call_output')), true);
  const result = upstream.sent.find(item => item.type === 'session.item.create');
  assert.equal(result.item.call_id, 'call_1');
  assert.match(result.item.output, /7 人/);
  assert.equal(qca.length, 1);
  assert.equal(qca[0].environmentVariables.AIPRO_CAPABILITY, 'tok');
  assert.equal(qca[0].toolParameterContext.role, 'superadmin');
  assert.match(qca[0].message, /aipro/);

  upstream.emit('message', JSON.stringify({ type: 'session.output_transcript.delta', delta: '目前报名 7 人。' }));
  upstream.emit('message', JSON.stringify({ type: 'session.output_audio.delta', delta: Buffer.alloc(1280, 3).toString('base64') }));
  const silence = Buffer.alloc(1280).toString('base64');
  for (let i = 0; i < 10; i++) upstream.emit('message', JSON.stringify({ type: 'session.output_audio.delta', delta: silence }));
  assert.equal(await waitFor(() => client.json('audio_end').length === 1, 1500), true);
  assert.ok(client.json('assistant_text').some(item => item.final === true && /7 人/.test(item.text)));
  const sentBefore = client.binary.length;
  upstream.emit('message', JSON.stringify({ type: 'session.output_audio.delta', delta: silence }));
  await sleep(60);
  assert.equal(client.binary.length, sentBefore);

  const inputBeforeEnd = upstream.sent.filter(item => item.type === 'session.input_audio.append').length;
  session.onAudio(Buffer.alloc(1280, 1));
  assert.equal(upstream.sent.filter(item => item.type === 'session.input_audio.append').length, inputBeforeEnd);
  session.onClientMessage(JSON.stringify({ type: 'playback_ended', turnId: 'turn' }));
  await sleep(260);
  session.onAudio(Buffer.alloc(1280, 1));
  assert.equal(upstream.sent.filter(item => item.type === 'session.input_audio.append').length, inputBeforeEnd + 1);
  session.close('test_done');
});

test('delayed user transcript does not interrupt an already-started Live answer', async () => {
  const { session, client, getUpstream } = makeSession(null);
  const started = session.start();
  const upstream = getUpstream();
  upstream.readyState = 1;
  upstream.emit('open');
  await sleep(5);
  upstream.emit('message', JSON.stringify({ type: 'session.updated', session: { model: 'qwen-audio-4.0-realtime-preview' } }));
  await started;
  session.onClientMessage(JSON.stringify({ type: 'start', greet: false }));
  upstream.emit('message', JSON.stringify({ type: 'session.output_transcript.delta', delta: '好的，我来回答。' }));
  upstream.emit('message', JSON.stringify({ type: 'session.output_audio.delta', delta: Buffer.alloc(1280, 2).toString('base64') }));
  assert.equal(client.json('audio_start').length, 1);
  upstream.emit('message', JSON.stringify({ type: 'session.input_transcript.delta', delta: '请介绍一下你的工作。' }));
  assert.equal(await waitFor(() => client.json('user_transcript').length === 1), true);
  assert.equal(client.json('interrupted').length, 0);
  assert.equal(client.json('audio_clear').length, 0);
  session.close('test_done');
});

test('Live session gates speaker echo and allows loud barge-in without self-loop', async () => {
  const clock = { now: 1_000_000 };
  const { session, client, getUpstream } = makeSession(null, clock);
  const started = session.start();
  const upstream = getUpstream();
  upstream.readyState = 1;
  upstream.emit('open');
  await sleep(5);
  upstream.emit('message', JSON.stringify({ type: 'session.updated', session: { model: 'qwen-audio-4.0-realtime-preview' } }));
  await started;
  session.onClientMessage(JSON.stringify({ type: 'start', greet: false }));
  upstream.emit('message', JSON.stringify({ type: 'session.output_transcript.delta', delta: '我现在说明天安排。' }));
  upstream.emit('message', JSON.stringify({ type: 'session.output_audio.delta', delta: Buffer.alloc(1280, 2).toString('base64') }));
  assert.equal(client.json('audio_start').length, 1);

  const countInputs = () => upstream.sent.filter(item => item.type === 'session.input_audio.append').length;
  assert.equal(countInputs(), 0);
  clock.now += 500;
  const echo = Buffer.alloc(1280);
  for (let i = 0; i < 1280; i += 2) echo.writeInt16LE(1600, i);
  for (let i = 0; i < 5; i++) session.onAudio(echo);
  assert.equal(countInputs(), 0);
  assert.equal(client.json('interrupted').length, 0);

  const loud = Buffer.alloc(1280);
  for (let i = 0; i < 1280; i += 2) loud.writeInt16LE(8000, i);
  session.onAudio(loud);
  session.onAudio(loud);
  assert.equal(client.json('interrupted').length, 0);
  session.onAudio(loud);
  assert.equal(client.json('interrupted').length, 1);
  assert.equal(client.json('audio_clear').length, 1);
  assert.equal(countInputs(), 3);
  assert.equal(client.json('user_transcript').length, 0);
  session.close('test_done');
});

async function waitFor(fn, timeoutMs = 1000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (fn()) return true;
    await sleep(10);
  }
  return fn();
}
