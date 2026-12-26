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
      principal: { channel: 'wechat', senderId: 'owner-demo', role: 'superadmin' }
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
  assert.match(qca[0].message, /\/data\/bin\/aipro/);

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
  // Short tail guard (80ms) prevents immediate speaker echo without swallowing the first words of the next turn.
  await sleep(35);
  session.onAudio(Buffer.alloc(1280, 1));
  assert.equal(upstream.sent.filter(item => item.type === 'session.input_audio.append').length, inputBeforeEnd);
  await sleep(80);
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

function pcmConstant(amplitude, bytes = 1280) {
  const buf = Buffer.alloc(bytes);
  for (let i = 0; i < bytes; i += 2) buf.writeInt16LE(amplitude, i);
  return buf;
}

test('Live session gates headphone low echo and allows loud voice barge-in', async () => {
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
  upstream.emit('message', JSON.stringify({ type: 'session.output_audio.delta', delta: pcmConstant(2400).toString('base64') }));
  assert.equal(client.json('audio_start').length, 1);

  const countInputs = () => upstream.sent.filter(item => item.type === 'session.input_audio.append').length;
  assert.equal(countInputs(), 0);
  // Headphone environment: low ambient/bleed during calibration window
  const quietBleed = pcmConstant(500);
  for (let i = 0; i < 6; i++) {
    clock.now += 250;
    session.onAudio(quietBleed);
  }
  assert.equal(countInputs(), 0);
  assert.equal(client.json('interrupted').length, 0);

  // User speaks loudly into earphone mic (4 consecutive frames)
  const loud = pcmConstant(8500);
  for (let i = 0; i < 3; i++) {
    clock.now += 40;
    session.onAudio(loud);
  }
  assert.equal(client.json('interrupted').length, 0);
  clock.now += 40;
  session.onAudio(loud);
  assert.equal(client.json('interrupted').length, 1);
  assert.equal(client.json('audio_clear').length, 1);
  assert.equal(countInputs(), 4);
  session.close('test_done');
});

test('Live session does not self-interrupt on delayed loud iPhone speakerphone echo', async () => {
  const clock = { now: 2_000_000 };
  const { session, client, getUpstream } = makeSession(null, clock);
  const started = session.start();
  const upstream = getUpstream();
  upstream.readyState = 1;
  upstream.emit('open');
  await sleep(5);
  upstream.emit('message', JSON.stringify({ type: 'session.updated', session: { model: 'qwen-audio-4.0-realtime-preview' } }));
  await started;
  session.onClientMessage(JSON.stringify({ type: 'start', greet: false }));

  // Emit AI speech in 400ms bursts like Qwen Live (rms ~0.12)
  const aiChunk = pcmConstant(4000, 7680);
  upstream.emit('message', JSON.stringify({ type: 'session.output_transcript.delta', delta: '营销管理流程分为四个核心阶段。' }));
  upstream.emit('message', JSON.stringify({ type: 'session.output_audio.delta', delta: aiChunk.toString('base64') }));
  assert.equal(client.json('audio_start').length, 1);

  // First 560ms: network + client jitter lead -> mic only hears quiet room noise (rms ~0.01)
  const roomNoise = pcmConstant(320);
  for (let i = 0; i < 14; i++) {
    clock.now += 40;
    session.onAudio(roomNoise);
  }
  // At t=560..1400ms: speakerphone echo arrives loudly (rms ~0.24 - 0.35)
  const speakerEcho1 = pcmConstant(8200); // rms 0.25
  for (let i = 0; i < 20; i++) {
    clock.now += 40;
    if (i % 10 === 0) upstream.emit('message', JSON.stringify({ type: 'session.output_audio.delta', delta: aiChunk.toString('base64') }));
    session.onAudio(speakerEcho1);
  }
  // At t=1400..3000ms: even louder stressed syllable echo (rms ~0.42) arrives!
  const speakerEchoLoud = pcmConstant(13800); // rms 0.42
  for (let i = 0; i < 25; i++) {
    clock.now += 40;
    if (i % 10 === 0) upstream.emit('message', JSON.stringify({ type: 'session.output_audio.delta', delta: aiChunk.toString('base64') }));
    session.onAudio(speakerEchoLoud);
  }
  // Must have ZERO false self-interruptions and ZERO echo audio sent upstream!
  assert.equal(client.json('interrupted').length, 0);
  assert.equal(client.json('audio_clear').length, 0);
  assert.equal(upstream.sent.filter(item => item.type === 'session.input_audio.append').length, 0);
  session.close('test_done');
});

test('client interrupt suppresses continuing upstream audio tail and ignores stale echo transcript', async () => {
  const clock = { now: 3_000_000 };
  const { session, client, getUpstream } = makeSession(null, clock);
  const started = session.start();
  const upstream = getUpstream();
  upstream.readyState = 1;
  upstream.emit('open');
  await sleep(5);
  upstream.emit('message', JSON.stringify({ type: 'session.updated', session: { model: 'qwen-audio-4.0-realtime-preview' } }));
  await started;
  session.onClientMessage(JSON.stringify({ type: 'start', greet: false }));

  upstream.emit('message', JSON.stringify({ type: 'session.output_transcript.delta', delta: '第一步是市场洞察，第二步是线索获取。' }));
  upstream.emit('message', JSON.stringify({ type: 'session.output_audio.delta', delta: pcmConstant(4000, 7680).toString('base64') }));
  assert.equal(client.json('audio_start').length, 1);
  const audioCountBefore = client.binary.length;

  // User taps interrupt button
  clock.now += 600;
  session.onClientMessage(JSON.stringify({ type: 'interrupt' }));
  assert.equal(client.json('audio_clear').length, 1);

  // Stale 1-char echo transcript arrives 100ms later + upstream keeps pouring old response audio for 5s
  clock.now += 100;
  upstream.emit('message', JSON.stringify({ type: 'session.input_transcript.delta', delta: '前' }));
  for (let i = 0; i < 20; i++) {
    clock.now += 250;
    upstream.emit('message', JSON.stringify({ type: 'session.output_audio.delta', delta: pcmConstant(4000, 7680).toString('base64') }));
  }
  // Old audio tail MUST NOT leak back to client!
  assert.equal(client.binary.length, audioCountBefore);
  assert.equal(client.json('audio_start').length, 1);

  // Upstream goes silent for 1050ms after interrupt hold, then starts a brand new reply -> plays cleanly!
  clock.now += 1050;
  upstream.emit('message', JSON.stringify({ type: 'session.output_audio.delta', delta: Buffer.alloc(7680).toString('base64') }));
  clock.now += 100;
  upstream.emit('message', JSON.stringify({ type: 'session.output_transcript.delta', delta: '好的，我们换个话题。' }));
  upstream.emit('message', JSON.stringify({ type: 'session.output_audio.delta', delta: pcmConstant(4000, 7680).toString('base64') }));
  assert.equal(client.json('audio_start').length, 2);
  assert.equal(client.binary.length, audioCountBefore + 1);
  session.close('test_done');
});

test('mid-sentence Qwen burst pause of 750ms does not prematurely chop turn', async () => {
  const { session, client, getUpstream } = makeSession(null);
  const started = session.start();
  const upstream = getUpstream();
  upstream.readyState = 1;
  upstream.emit('open');
  await sleep(5);
  upstream.emit('message', JSON.stringify({ type: 'session.updated', session: { model: 'qwen-audio-4.0-realtime-preview' } }));
  await started;
  session.onClientMessage(JSON.stringify({ type: 'start', greet: false }));

  upstream.emit('message', JSON.stringify({ type: 'session.output_transcript.delta', delta: '第一句先讲重点，' }));
  upstream.emit('message', JSON.stringify({ type: 'session.output_audio.delta', delta: pcmConstant(4000, 7680).toString('base64') }));
  assert.equal(client.json('audio_start').length, 1);
  await sleep(750);
  // Must STILL be on the same turn (not finalized at 600ms!)
  assert.equal(client.json('audio_end').length, 0);
  upstream.emit('message', JSON.stringify({ type: 'session.output_transcript.delta', delta: '第二句接着展开。' }));
  upstream.emit('message', JSON.stringify({ type: 'session.output_audio.delta', delta: pcmConstant(4000, 7680).toString('base64') }));
  assert.equal(client.json('audio_start').length, 1);
  assert.equal(await waitFor(() => client.json('audio_end').length === 1, 1600), true);
  session.close('test_done');
});

test('static greeting calibrates speakerphone echo profile and blocks tail echo', async () => {
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'vc-greet-'));
  const greetFile = join(dir, 'greeting.pcm');
  // 1.0s of voiced 24kHz PCM16 (48000 bytes, rms ~0.12)
  writeFileSync(greetFile, pcmConstant(4000, 48000));
  const clock = { now: 4_000_000 };
  const client = new FakeWs();
  let upstream = null;
  const config = sessionConfig({
    voiceEngine: 'live',
    session: { ...sessionConfig().session, greeting: true },
    live: { enabled: true, url: 'wss://example.invalid/live', frontModel: 'qwen-audio-4.0-realtime-preview', voice: 'wulong', greetingAudioPath: greetFile },
    tts: { endpoint: 'https://example.invalid/tts', apiKey: 'key', ownerVoice: 'voice', timeoutMs: 5000 }
  });
  const session = new VoiceCallLiveSession({
    ws: client, config, sessionId: 'vc_greet_test', ip: '127.0.0.1',
    metrics: null, logger: () => {}, now: () => clock.now,
    deps: { LiveWebSocket: class extends FakeUpstream { constructor(u, o) { super(u, o); upstream = this; } } }
  });
  try {
    const started = session.start();
    upstream.readyState = 1;
    upstream.emit('open');
    await sleep(5);
    upstream.emit('message', JSON.stringify({ type: 'session.updated', session: { model: 'qwen-audio-4.0-realtime-preview' } }));
    await started;
    session.onClientMessage(JSON.stringify({ type: 'start', greet: true }));
    assert.equal(client.json('audio_start').length, 1);
    assert.equal(await waitFor(() => client.json('audio_end').length === 1, 1500), true);

    // Speakerphone echo arrives at t=400..1300ms (after 280ms client jitter buffer)
    clock.now += 400;
    for (let i = 0; i < 20; i++) {
      clock.now += 40;
      session.onAudio(pcmConstant(10000)); // rms 0.305
    }
    // Tail echo at t=1400ms (past greeting duration 1000ms, still inside guard!) must be gated
    clock.now += 200;
    session.onAudio(pcmConstant(7000));
    assert.equal(upstream.sent.filter(item => item.type === 'session.input_audio.append').length, 0);
    assert.ok(session.sessionEchoPeakRms >= 0.3);
    assert.ok(session.sessionEchoGain >= 1.5);
    session.close('test_done');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

async function waitFor(fn, timeoutMs = 1000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (fn()) return true;
    await sleep(10);
  }
  return fn();
}

test('Live session blocks pre-ready upstream audio and retries voice mismatch on session.updated', async () => {
  const { session, client, getUpstream } = makeSession(null);
  const started = session.start();
  const upstream = getUpstream();
  upstream.readyState = 1;
  upstream.emit('open');
  await sleep(5);
  // Pre-session.updated audio (default female yunshu) MUST be completely ignored
  upstream.emit('message', JSON.stringify({ type: 'session.output_audio.delta', delta: pcmConstant(5000, 7680).toString('base64') }));
  assert.equal(client.binary.length, 0);
  assert.equal(client.json('audio_start').length, 0);

  // First session.updated reports mismatched voice -> triggers retry session.update
  upstream.emit('message', JSON.stringify({ type: 'session.updated', session: { model: 'qwen-audio-4.0-realtime-preview', voice: 'yunshu' } }));
  await sleep(10);
  const updates = upstream.sent.filter(item => item.type === 'session.update');
  assert.equal(updates.length, 2);
  assert.equal(updates[1].session.voice, 'wulong');
  assert.equal(session.upstreamReady, false);

  // Second session.updated confirms desired voice wulong
  upstream.emit('message', JSON.stringify({ type: 'session.updated', session: { model: 'qwen-audio-4.0-realtime-preview', voice: 'wulong' } }));
  await started;
  assert.equal(session.upstreamReady, true);
  assert.equal(client.json('ready').length, 1);

  // Active greetingTurnId must block any overlapping upstream audio
  session.greetingTurnId = 'greet_active';
  upstream.emit('message', JSON.stringify({ type: 'session.output_transcript.delta', delta: '冲突语音' }));
  upstream.emit('message', JSON.stringify({ type: 'session.output_audio.delta', delta: pcmConstant(5000, 7680).toString('base64') }));
  assert.equal(client.binary.length, 0);
  session.greetingTurnId = null;
  session.close('test_done');
});

test('Live session plans visual during streaming so diagram appears with speech, keeps diagram across short turns, and clears only when requested', async () => {
  const calls = [];
  const client = new FakeWs();
  let upstream = null;
  const config = sessionConfig({
    voiceEngine: 'live',
    live: { enabled: true, url: 'wss://example.invalid/live', frontModel: 'qwen-audio-4.0-realtime-preview', voice: 'wulong' },
    tts: { endpoint: 'https://example.invalid/tts', apiKey: 'key', ownerVoice: 'voice', timeoutMs: 5000 },
    planVisual: async (req) => {
      calls.push(req);
      if (req.question.includes('嗯嗯')) return { kind: 'none', explicit: true, clear: false, source: 'model' };
      return {
        kind: 'flow', kindLabel: '流程', title: 'IPD研发流程', template: 'flow_h4', source: 'model',
        slots: { title: 'IPD研发流程', items: [{ label: '立项', sub: '明确目标' }, { label: '计划', sub: '拉齐规格' }, { label: '开发', sub: '并行交付' }, { label: '发布', sub: '试点上线' }] }
      };
    }
  });
  const session = new VoiceCallLiveSession({
    ws: client, config, sessionId: 'vc_vis_test', ip: '127.0.0.1',
    metrics: null, logger: () => {},
    deps: { LiveWebSocket: class extends FakeUpstream { constructor(u, o) { super(u, o); upstream = this; } } }
  });
  const started = session.start();
  upstream.readyState = 1;
  upstream.emit('open');
  await sleep(5);
  upstream.emit('message', JSON.stringify({ type: 'session.updated', session: { model: 'qwen-audio-4.0-realtime-preview', voice: 'wulong' } }));
  await started;
  session.onClientMessage(JSON.stringify({ type: 'start', greet: false }));

  // Streaming answer text is enough to start planning immediately, so the diagram appears while the answer is still being spoken.
  session.history.push({ role: 'user', content: '讲讲IPD' });
  upstream.emit('message', JSON.stringify({ type: 'session.output_transcript.delta', delta: 'IPD研发管理包含立项评估、方案计划、跨部门并行开发以及试点发布四个核心阶段。' }));
  assert.equal(await waitFor(() => client.json('visual_payload').length === 1, 800), true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].phase, 'stream');
  assert.equal(client.json('visual_payload')[0].visual.template, 'flow_h4');
  assert.ok(session.currentVisual && session.currentVisual.template === 'flow_h4');

  // Final answer completes -> diagram already sent during speech must not duplicate.
  session.finalizeAssistant();
  await sleep(150);
  assert.equal(client.json('visual_payload').length, 1);
  assert.equal(calls.length, 1);

  // Non-clear kind:none must NOT wipe the displayed diagram
  session.sendVisualPayload('turn_short', { kind: 'none', explicit: true, clear: false });
  assert.equal(client.json('visual_payload').length, 1);
  assert.ok(session.currentVisual && session.currentVisual.template === 'flow_h4');

  // Explicit clear utterance clears diagram with clear:true
  session.assistant = null;
  upstream.emit('message', JSON.stringify({ type: 'session.input_transcript.delta', delta: '把图关掉' }));
  session.finalizeUser();
  assert.equal(client.json('visual_payload').length, 2);
  assert.equal(client.json('visual_payload')[1].visual.clear, true);
  assert.equal(session.currentVisual, null);
  session.close('test_done');
});

test('Live session retries early visual planning during speech when first attempt yields no chart', async () => {
  let calls = 0;
  const client = new FakeWs();
  let upstream = null;
  const config = sessionConfig({
    voiceEngine: 'live',
    live: { enabled: true, url: 'wss://example.invalid/live', frontModel: 'qwen-audio-4-0-realtime-preview', voice: 'wulong' },
    tts: { endpoint: 'https://example.invalid/tts', apiKey: 'key', ownerVoice: 'voice', timeoutMs: 5000 },
    planVisual: async (req) => {
      calls++;
      if (calls === 1) return { kind: 'none', explicit: true, clear: false, source: 'model' };
      return {
        kind: 'concept', kindLabel: '概念图', title: '本体论', template: 'concept_map3', source: 'model',
        slots: { title: '本体论', items: [{ label: '世界构成' }, { label: '实体属性' }, { label: '关系' }] }
      };
    }
  });
  const session = new VoiceCallLiveSession({
    ws: client, config, sessionId: 'vc_vis_retry', ip: '127.0.0.1',
    metrics: null, logger: () => {},
    deps: { LiveWebSocket: class extends FakeUpstream { constructor(u, o) { super(u, o); upstream = this; } } }
  });
  const started = session.start();
  upstream.readyState = 1;
  upstream.emit('open');
  await sleep(5);
  upstream.emit('message', JSON.stringify({ type: 'session.updated', session: { model: 'qwen-audio-4-0-realtime-preview', voice: 'wulong' } }));
  await started;
  session.onClientMessage(JSON.stringify({ type: 'start', greet: false }));
  session.history.push({ role: 'user', content: '什么是本体论' });
  upstream.emit('message', JSON.stringify({ type: 'session.output_transcript.delta', delta: '本体论是研究世界构成与关系的哲学分支。' }));
  assert.equal(await waitFor(() => calls === 1, 500), true);
  assert.equal(client.json('visual_payload').length, 0);
  await sleep(1200);
  upstream.emit('message', JSON.stringify({ type: 'session.output_transcript.delta', delta: '在AI里用来表示实体、属性和关系。' }));
  assert.equal(await waitFor(() => calls >= 2, 500), true);
  assert.equal(await waitFor(() => client.json('visual_payload').length === 1, 500), true);
  assert.equal(client.json('visual_payload')[0].visual.template, 'concept_map3');
  session.close('test_done');
});

test('Live session draws immediately from tool results and cancels filler visual planning', async () => {
  const visualCalls = [];
  const client = new FakeWs();
  let upstream = null;
  const config = sessionConfig({
    voiceEngine: 'live',
    live: { enabled: true, url: 'wss://example.invalid/live', frontModel: 'qwen-audio-4-0-realtime-preview', voice: 'wulong' },
    tts: { endpoint: 'https://example.invalid/tts', apiKey: 'key', ownerVoice: 'voice', timeoutMs: 5000 },
    qcaBrain: { answer: async () => ({ text: '查到你有 3 位学员：张三、李四、王五。' }) },
    planVisual: async (req) => {
      visualCalls.push(req);
      if (!req.knowledge) return { kind: 'none', keep: true, source: 'model' };
      return {
        kind: 'semantic', kindLabel: '人员画像', title: '学员情况', template: 'persona_maturity_map', source: 'model',
        slots: { title: '学员情况', layout: 'persona', blocks: { people: [{ id: 'p1', name: '张三', role: '学员', maturity: '探索', contact: '首次接触', avatar: 'neutral' }] } }
      };
    }
  });
  const session = new VoiceCallLiveSession({
    ws: client, config, sessionId: 'vc_tool_vis', ip: '127.0.0.1',
    metrics: null, logger: () => {},
    deps: { LiveWebSocket: class extends FakeUpstream { constructor(u, o) { super(u, o); upstream = this; } } }
  });
  const started = session.start();
  upstream.readyState = 1;
  upstream.emit('open');
  await sleep(5);
  upstream.emit('message', JSON.stringify({ type: 'session.updated', session: { model: 'qwen-audio-4.0-realtime-preview', voice: 'wulong' } }));
  await started;
  session.onClientMessage(JSON.stringify({ type: 'start', greet: false }));
  session.history.push({ role: 'user', content: '帮我看看我的学员情况' });
  upstream.emit('message', JSON.stringify({ type: 'session.output_transcript.delta', delta: '好的，我查一下。' }));
  await sleep(30);
  assert.equal(visualCalls.length, 0);
  upstream.emit('message', JSON.stringify({
    type: 'session.event',
    event: { type: 'response.output_item.added', item: { type: 'function_call', name: 'ask_aipro', call_id: 'call_students', arguments: '{"question":"查一下我的学员"}' } }
  }));
  assert.equal(await waitFor(() => client.json('visual_payload').length === 1, 1000), true);
  assert.ok(visualCalls.some(c => String(c.knowledge || '').includes('张三')));
  assert.equal(client.json('visual_payload')[0].visual.template, 'persona_maturity_map');
  session.close('test_done');
});

test('Live session re-arms outputEndTimer after ask_aipro finishes so input gate never deadlocks', async () => {
  const { session, client, getUpstream } = makeSession(null);
  const started = session.start();
  const upstream = getUpstream();
  upstream.readyState = 1;
  upstream.emit('open');
  await sleep(5);
  upstream.emit('message', JSON.stringify({ type: 'session.updated', session: { model: 'qwen-audio-4.0-realtime-preview', voice: 'wulong' } }));
  await started;
  session.onClientMessage(JSON.stringify({ type: 'start', greet: false }));

  // Pre-tool filler sets this.assistant, then tool runs and upstream stays silent afterwards
  upstream.emit('message', JSON.stringify({ type: 'session.output_transcript.delta', delta: '我帮你查一下。' }));
  upstream.emit('message', JSON.stringify({
    type: 'session.event',
    event: { type: 'response.output_item.added', item: { type: 'function_call', name: 'ask_aipro', call_id: 'call_stall', arguments: '{"question":"查一下"}' } }
  }));
  assert.equal(await waitFor(() => upstream.sent.some(item => item.type === 'session.item.create'), 1000), true);
  assert.ok(session.outputEndTimer !== null);
  session.close('test_done');
});

test('visual drilldown stack restores parent on visual_back and clears on topic switch', () => {
  const client = new FakeWs();
  const session = new VoiceCallLiveSession({
    ws: client,
    config: sessionConfig({ voiceEngine: 'live', live: { enabled: true, url: 'wss://example.invalid/live', frontModel: 'm', voice: 'wulong' } }),
    sessionId: 'vc_visual_stack', ip: '127.0.0.1', metrics: null, logger: () => {}
  });
  const root = {
    kind: 'semantic', template: 'swimlane_role', kindLabel: '投诉流程', title: '客户投诉处理流程',
    action: 'new_topic', path: ['客户投诉处理流程'], rootTitle: '客户投诉处理流程',
    slots: {
      roles: [{ id: 'front', label: '一线客服', type: 'human' }],
      phases: [{ id: 'p1', label: '受理' }],
      items: [{ id: 's1', role: 'front', stage: 'p1', label: '登记受理', kind: 'start' }],
      edges: []
    }
  };
  const child = {
    kind: 'semantic', template: 'swimlane_role', kindLabel: '环节拆解', title: '人工复核 · 环节拆解',
    action: 'drilldown', path: ['客户投诉处理流程', '人工复核'], rootTitle: '客户投诉处理流程',
    focus: { mode: 'drilldown', label: '人工复核', parentTitle: '客户投诉处理流程', parentTemplate: 'swimlane_role', path: ['客户投诉处理流程', '人工复核'] },
    slots: {
      roles: [{ id: 'front', label: '一线客服', type: 'human' }],
      phases: [{ id: 'p1', label: '核对' }],
      items: [{ id: 's1', role: 'front', stage: 'p1', label: '核对证据', kind: 'start' }],
      edges: []
    }
  };
  session.sendVisualPayload('t1', root);
  session.sendVisualPayload('t2', child);
  assert.equal(session.visualStack.length, 1);
  assert.equal(session.currentVisual.action, 'drilldown');
  assert.equal(session.currentVisual.focus.label, '人工复核');

  session.onClientMessage(JSON.stringify({ type: 'visual_back' }));
  const restored = client.json('visual_payload').at(-1).visual;
  assert.equal(restored.template, 'swimlane_role');
  assert.equal(restored.title, '客户投诉处理流程');
  assert.equal(restored.restore, true);
  assert.equal(session.visualStack.length, 0);
  assert.equal(session.currentVisual.title, '客户投诉处理流程');

  // Switching to an unrelated topic shows a rough topic sketch immediately instead of going blank.
  session.user.text = '我们换个话题，聊聊组织变革怎么落地。';
  session.finalizeUser();
  const stub = client.json('visual_payload').at(-1).visual;
  assert.equal(stub.kind, 'topic');
  assert.equal(stub.stub, true);
  assert.ok(stub.title.includes('组织变革'));
  assert.equal(session.currentVisual, null);
  assert.equal(session.visualStack.length, 0);
  session.close('test_done');
});
