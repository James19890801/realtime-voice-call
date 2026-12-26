import test from 'node:test';
import assert from 'node:assert/strict';
import { VoiceCallSession } from '../src/call-session.mjs';
import { FakeAsr, FakeWs, sessionConfig, fakeStreamTtsFactory, sleep } from './helpers.mjs';
import { speechRequest as profileSpeechRequest } from '../src/voice-profile.mjs';

function makeSession({ config = {}, ttsOptions = {}, qcaText = '你好，我是小詹。', qcaImpl, profile = null, loadProfileContext = null, aiproContext = null, speechRequestImpl = () => ({ model: 'stub', input: {} }) } = {}) {
  const ws = new FakeWs();
  const asr = new FakeAsr();
  const calls = { asr: [], tts: [], qca: [] };
  const finalConfig = sessionConfig({
    ...config,
    qcaBrain: {
      answer: async (request) => {
        calls.qca.push(request);
        if (qcaImpl) return qcaImpl(request);
        return { text: typeof qcaText === 'function' ? qcaText(request) : qcaText };
      }
    }
  });
  const session = new VoiceCallSession({
    ws, config: finalConfig, sessionId: 'vc_test_session', ip: '127.0.0.1', metrics: { record: row => { calls.metric = row; } },
    now: Date.now, profile, aiproContext,
    deps: {
      createAsr: () => { calls.asr.push(asr); return asr; },
      streamTts: fakeStreamTtsFactory({ onCall: call => calls.tts.push(call), ...ttsOptions }),
      speechRequest: speechRequestImpl,
      ...(loadProfileContext ? { loadProfileContext } : {}),
      onClose: () => { calls.closed = true; }
    }
  });
  return { session, ws, asr, calls };
}

async function waitFor(fn, timeoutMs = 1500) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (fn()) return true;
    await sleep(10);
  }
  return fn();
}

test('normal turn: ASR final -> QCA -> cloned TTS audio -> audio_end', async () => {
  const { session, ws, asr, calls } = makeSession({ qcaText: '你好，我是小詹，今天想聊什么？' });
  await session.start();
  assert.equal(asr.connected, true);
  assert.equal(ws.json('ready').length, 1);
  asr.emit('final', { text: '你好，你是谁？' });
  assert.equal(await waitFor(() => ws.json('audio_end').length === 1), true);
  assert.equal(calls.qca.length, 1);
  assert.match(calls.qca[0].message, /你好，你是谁/);
  assert.equal(ws.json('assistant_text')[0].text, '你好，我是小詹，今天想聊什么？');
  assert.equal(ws.json('audio_start')[0].lang, 'zh');
  assert.equal(ws.binary.length, 2);
  assert.ok(calls.metric.audioMs > 0);
  session.close('test_done');
});

test('cascade starts visual planning during streaming answer and sends it while speaking', async () => {
  let planReq = null;
  let releasePlan = null;
  let qcaFinished = false;
  const { session, ws, asr } = makeSession({
    config: {
      planVisual: (req) => {
        planReq = req;
        return new Promise((resolve) => { releasePlan = resolve; });
      }
    },
    qcaImpl: async (request) => {
      request.onText('这是一段比较长的回答内容，');
      await sleep(20);
      request.onText('用来测试边讲边画图的同步节奏。');
      await sleep(400);
      qcaFinished = true;
      return { text: '这是一段比较长的回答内容，用来测试边讲边画图的同步节奏。' };
    }
  });
  await session.start();
  asr.emit('final', { text: '帮我画一下流程' });
  assert.equal(await waitFor(() => Boolean(planReq), 500), true);
  assert.equal(planReq.phase, 'stream');
  assert.equal(qcaFinished, false);
  releasePlan({ kind: 'flow', kindLabel: '流程', title: '同步测试', template: 'flow_h4', slots: { title: '同步测试', items: [] } });
  assert.equal(await waitFor(() => ws.json('visual_payload').some(v => v.visual.template === 'flow_h4'), 500), true);
  assert.equal(qcaFinished, false);
  assert.equal(await waitFor(() => ws.json('audio_end').length === 1, 1500), true);
  await sleep(120);
  assert.equal(ws.json('visual_payload').filter(v => v.visual.template === 'flow_h4').length, 1);
  assert.ok(ws.json('visual_payload')[0].visual.kind === 'topic');
  session.close('test_done');
});

test('verified profile context is prefetched, awaited and injected into QCA', async () => {
  let loaderCalls = 0;
  let loadedProfile = null;
  const { session, ws, asr, calls } = makeSession({
    profile: { id: 'p-1', name: '王五' },
    qcaText: '记得，我们上次聊过流程管理。',
    loadProfileContext: async (profile) => {
      loaderCalls++;
      loadedProfile = profile;
      await sleep(140);
      return '[已验证本人] 姓名：王五。\n学习中心记录：最近在学流程管理。';
    }
  });
  await session.start();
  asr.emit('final', { text: '你还记得我吗？' });
  assert.equal(await waitFor(() => ws.json('audio_end').length === 1), true);
  assert.equal(loaderCalls, 1);
  assert.equal(loadedProfile.id, 'p-1');
  assert.match(calls.qca[0].message, /学习中心姓名\+手机号验证/);
  assert.match(calls.qca[0].message, /王五/);
  assert.match(calls.qca[0].context.profile, /最近在学流程管理/);
  session.close('test_done');
});

test('verified aipro capability is forwarded to QCA tool context', async () => {
  const { session, ws, asr, calls } = makeSession({
    qcaText: '目前报名 7 人。',
    profile: { id: 'p-1', name: '测试用户' },
    aiproContext: {
      environmentVariables: { AIPRO_BASE_URL: 'https://your-domain.example', AIPRO_CAPABILITY: 'tok', AIPRO_MESSAGE_ID: 'm1' },
      principal: { channel: 'wechat', senderId: 'owner-demo', role: 'superadmin' }
    }
  });
  await session.start();
  asr.emit('final', { text: '查一下当前报名人数' });
  assert.equal(await waitFor(() => ws.json('audio_end').length === 1), true);
  assert.equal(calls.qca[0].environmentVariables.AIPRO_CAPABILITY, 'tok');
  assert.deepEqual(calls.qca[0].toolParameterContext, { channel: 'wechat', senderId: 'owner-demo', role: 'superadmin' });
  assert.match(calls.qca[0].message, /\/data\/bin\/aipro/);
  session.close('test_done');
});

test('assistant_text carries concept metadata without changing spoken text', async () => {
  const text = 'AI Agent 会通过 RAG 调用知识库，再给答案。';
  const { session, ws, asr } = makeSession({ qcaText: text });
  await session.start();
  asr.emit('final', { text: 'AI Agent 和 RAG 是什么关系？' });
  assert.equal(await waitFor(() => ws.json('audio_end').length === 1), true);
  const message = ws.json('assistant_text')[0];
  assert.equal(message.text, text);
  assert.deepEqual(message.concepts.map(item => item.id), ['ai-agent', 'rag']);
  assert.equal(message.segments.map(item => item.text).join(''), text);
  assert.equal(message.segments.filter(item => item.type === 'concept').length, 2);
  session.close('test_done');
});

test('language preference stays sticky across turns until explicitly switched', async () => {
  let n = 0;
  const { session, ws, asr, calls } = makeSession({ qcaText: () => (++n === 1 ? 'Sure, let us speak English.' : 'Let us continue in English.') });
  await session.start();
  asr.emit('final', { text: '接下来用英语跟我聊' });
  assert.equal(await waitFor(() => ws.json('audio_end').length === 1), true);
  assert.match(calls.qca[0].message, /请用英语回答/);
  assert.equal(await waitFor(() => ws.json('state').some(item => item.state === 'listening')), true);
  asr.emit('final', { text: '那你说说怎么开始？' });
  assert.equal(await waitFor(() => ws.json('audio_end').length === 2), true);
  assert.match(calls.qca[1].message, /请用英语回答/);
  assert.match(calls.qca[1].message, /已锁定回复语言为英语/);
  assert.equal(ws.json('audio_start')[1].lang, 'en');
  session.close('test_done');
});

test('short explicit stop interrupts playback and pure stop does not start a new model turn', async () => {
  const { session, ws, asr, calls } = makeSession({
    qcaText: '你先停下来听我把这一段完整讲完，然后我们再继续下一步。',
    ttsOptions: { chunks: 8, delayMs: 40, hold: true }
  });
  await session.start();
  asr.emit('final', { text: '开始讲一下' });
  assert.equal(await waitFor(() => ws.json('audio_start').length === 1), true);
  asr.emit('partial', { text: '停' });
  assert.equal(await waitFor(() => ws.json('interrupted').length === 1, 600), true);
  asr.emit('final', { text: '停' });
  await sleep(350);
  assert.equal(calls.qca.length, 1);
  session.close('test_done');
});

test('barge-in partial followed by a real question queues only the question', async () => {
  let n = 0;
  const { session, ws, asr, calls } = makeSession({
    qcaText: () => (++n === 1 ? '这是一段很长的讲解，讲流程和真正的重点。' : 'RAG 是检索增强生成。'),
    ttsOptions: { chunks: 8, delayMs: 40, hold: true }
  });
  await session.start();
  asr.emit('final', { text: '给我讲一段' });
  assert.equal(await waitFor(() => ws.json('audio_start').length === 1), true);
  asr.emit('partial', { text: '等一下，我想问' });
  assert.equal(await waitFor(() => ws.json('interrupted').length === 1, 600), true);
  asr.emit('final', { text: '等一下，我想问RAG是什么' });
  assert.equal(await waitFor(() => calls.qca.length === 2, 1500), true);
  assert.match(calls.qca[1].message, /我想问RAG是什么/);
  assert.doesNotMatch(calls.qca[1].message, /等一下，我想问/);
  session.close('test_done');
});

test('history keeps full prior context up to the 200K token budget and only then compacts', async () => {
  const { session, ws, asr, calls } = makeSession({
    qcaText: () => '好的，我记住了。'
  });
  await session.start();
  asr.emit('final', { text: '我的项目代号叫星火计划' });
  assert.equal(await waitFor(() => ws.json('audio_end').length === 1), true);
  assert.equal(await waitFor(() => ws.json('state').some(item => item.state === 'listening')), true);
  asr.emit('final', { text: '刚才我说项目代号叫什么？' });
  assert.equal(await waitFor(() => ws.json('audio_end').length === 2), true);
  assert.match(calls.qca[1].context.thread, /星火计划/);
  assert.match(calls.qca[1].context.thread, /同一通语音通话历史/);
  for (let i = 0; i < 60; i++) session.appendHistory('user', '第' + i + '轮背景资料' + '很长的上下文'.repeat(100));
  assert.equal(session.historySummary, '');
  for (let i = 0; i < 240; i++) session.appendHistory('user', '第' + i + '轮长资料' + '需要长期保留的上下文'.repeat(80));
  assert.ok(session.historySummary.length > 0);
  assert.ok(session.estimateHistoryTokens() <= 200_000);
  assert.match(session.buildContext().thread, /较早对话摘要/);
  session.close('test_done');
});

test('reuses the same QCA session handle when the brain returns one', async () => {
  let n = 0;
  const { session, ws, asr, calls } = makeSession({
    qcaImpl: async () => {
      n++;
      return { text: n === 1 ? '第一轮。' : '第二轮。', sessionId: 'sess_keep_1', lastEventId: 'evt_idle_' + n };
    }
  });
  await session.start();
  asr.emit('final', { text: '第一句' });
  assert.equal(await waitFor(() => ws.json('audio_end').length === 1), true);
  assert.equal(await waitFor(() => ws.json('state').some(item => item.state === 'listening')), true);
  asr.emit('final', { text: '第二句' });
  assert.equal(await waitFor(() => ws.json('audio_end').length === 2), true);
  assert.equal(calls.qca[0].sessionId, undefined);
  assert.equal(calls.qca[0].lastEventId, undefined);
  assert.equal(calls.qca[0].keepSession, true);
  assert.equal(calls.qca[1].sessionId, 'sess_keep_1');
  assert.equal(calls.qca[1].lastEventId, 'evt_idle_1');
  assert.equal(calls.qca[1].keepSession, true);
  session.close('test_done');
});

test('explicit English switch is detected and passed to QCA and TTS', async () => {
  const { session, ws, asr, calls } = makeSession({ qcaText: 'Sure, this is Xiao Zhan speaking.' });
  await session.start();
  asr.emit('final', { text: '接下来用英语跟我聊，介绍一下你自己' });
  assert.equal(await waitFor(() => ws.json('audio_end').length === 1), true);
  assert.equal(calls.qca[0].message.includes('请用英语回答'), true);
  assert.equal(calls.tts[0].language, 'en');
  assert.equal(ws.json('audio_start')[0].lang, 'en');
  session.close('test_done');
});

test('barge-in cancels TTS, sends audio_clear and accepts the new turn', async () => {
  let callsCount = 0;
  const { session, ws, asr } = makeSession({
    qcaText: () => (++callsCount === 1 ? '这是一段很长的回答，会持续说很久，用来验证用户随时插话打断。' : '好的，英文来了。'),
    ttsOptions: { chunks: 8, delayMs: 40, hold: true }
  });
  await session.start();
  asr.emit('final', { text: '给我讲一段长一点的内容' });
  assert.equal(await waitFor(() => ws.json('audio_start').length === 1), true);
  asr.emit('partial', { text: '等一下，换个问题' });
  assert.equal(await waitFor(() => ws.json('interrupted').length === 1), true);
  assert.equal(ws.json('audio_clear').length >= 1, true);
  assert.equal(ws.json('interrupted')[0].reason, 'barge_in');
  asr.emit('final', { text: '用英语说你好' });
  assert.equal(await waitFor(() => ws.json('assistant_text').length >= 2), true);
  assert.equal(ws.json('assistant_text')[1].text, '好的，英文来了。');
  session.close('test_done');
});

test('ambient noise and backchannels do not interrupt assistant playback', async () => {
  const { session, ws, asr, calls } = makeSession({
    qcaText: '先把现状流程画出来，再看每个环节卡在哪里。',
    ttsOptions: { chunks: 8, delayMs: 40, hold: true }
  });
  await session.start();
  asr.emit('final', { text: '怎么开始流程管理？' });
  assert.equal(await waitFor(() => ws.json('audio_start').length === 1), true);
  asr.emit('speech_started');
  asr.emit('partial', { text: '叮铃铃' });
  asr.emit('final', { text: '叮铃铃' });
  asr.emit('speech_started');
  asr.emit('partial', { text: '好的' });
  asr.emit('final', { text: '好的' });
  asr.emit('speech_started');
  asr.emit('partial', { text: '今天天气不错' });
  await sleep(360);
  assert.equal(ws.json('interrupted').length, 0);
  asr.emit('final', { text: '今天天气不错' });
  await sleep(80);
  assert.equal(ws.json('interrupted').length, 0);
  assert.equal(calls.qca.length, 1);
  session.close('test_done');
});

test('soft long speech does not interrupt but loud speech does', async () => {
  const pcmFrame = (amplitude) => {
    const buffer = Buffer.alloc(1280);
    for (let i = 0; i < 640; i++) buffer.writeInt16LE(Math.round(amplitude * 32767), i * 2);
    return buffer;
  };
  const { session, ws, asr, calls } = makeSession({
    qcaText: '先把现状流程画出来，再看每个环节卡在哪里，然后一起决定优化顺序。',
    ttsOptions: { chunks: 8, delayMs: 40, hold: true }
  });
  await session.start();
  asr.emit('final', { text: '怎么开始流程管理？' });
  assert.equal(await waitFor(() => ws.json('audio_start').length === 1), true);
  for (let i = 0; i < 6; i++) session.onAudio(pcmFrame(0.05));
  asr.emit('speech_started');
  asr.emit('partial', { text: '我想问一下这个问题应该怎么处理' });
  await sleep(350);
  assert.equal(ws.json('interrupted').length, 0);
  asr.emit('final', { text: '我想问一下这个问题应该怎么处理' });
  await sleep(120);
  assert.equal(ws.json('interrupted').length, 0);
  for (let i = 0; i < 6; i++) session.onAudio(pcmFrame(0.5));
  asr.emit('speech_started');
  asr.emit('partial', { text: '我想问一下另外那个问题应该怎么处理' });
  assert.equal(await waitFor(() => ws.json('interrupted').length === 1, 800), true);
  assert.equal(calls.qca.length, 1);
  session.close('test_done');
});

test('TTS speechRequest wrapper applies the configured 1.3 rate and design voice', () => {
  const { session } = makeSession({});
  session.config.tts.rate = 1.3;
  session.config.tts.voiceMode = 'design';
  session.config.tts.designVoiceModel = 'cosyvoice-v3.5-plus';
  session.config.tts.designVoiceId = 'cosyvoice-v3.5-plus-vd-gdboy01-test';
  const request = session.voice.speechRequest('你好，我是小詹。', 'zh', 'voice_owner');
  assert.equal(request.model, 'cosyvoice-v3.5-plus');
  assert.equal(request.input.voice, 'cosyvoice-v3.5-plus-vd-gdboy01-test');
  assert.equal(request.input.rate, 1.3);
  assert.equal(request.input.pitch, 1);
});

test('design owner voice keeps X4 speech profile without re-overriding instruction or pitch', () => {
  const voice = 'cosyvoice-v3.5-plus-vd-gdboy01-32d37ea63aa648bc890b7ad86190d738';
  const ws = new FakeWs();
  const config = sessionConfig({});
  Object.assign(config.tts, { ownerVoice: voice, voiceMode: 'design', designVoiceId: voice, rate: 1.15 });
  const session = new VoiceCallSession({
    ws, config, sessionId: 'vc_design_owner', ip: '127.0.0.1', metrics: { record() {} },
    now: Date.now,
    deps: {
      createAsr: () => new FakeAsr(),
      streamTts: fakeStreamTtsFactory({}),
      speechRequest: profileSpeechRequest
    }
  });
  const original = '你问的那个流程问题，我刚想了一下。其实不用急着上工具，先把最卡的那一步画出来，反而更快。要不要我陪你理一遍？';
  const request = session.voice.speechRequest(original, 'zh', voice);
  assert.equal(request.model, 'cosyvoice-v3.5-plus');
  assert.equal(request.input.voice, voice);
  assert.equal(request.input.rate, 1.15);
  assert.equal(request.input.pitch, 0.98);
  assert.match(request.input.instruction, /发语音/);
  assert.match(request.input.text, /……/);
});

test('explicit stop command or long stable speech still interrupts', async () => {
  const { session, ws, asr } = makeSession({
    qcaText: '先把现状流程画出来，再看每个环节卡在哪里。',
    ttsOptions: { chunks: 8, delayMs: 40, hold: true }
  });
  await session.start();
  asr.emit('final', { text: '怎么开始流程管理？' });
  assert.equal(await waitFor(() => ws.json('audio_start').length === 1), true);
  asr.emit('speech_started');
  asr.emit('partial', { text: '停一下' });
  assert.equal(await waitFor(() => ws.json('interrupted').length === 1), true);
  assert.equal(ws.json('interrupted')[0].reason, 'barge_in');
  session.close('test_done');
});

test('echo of assistant speech during playback is ignored, not treated as a new turn', async () => {
  const { session, ws, asr, calls } = makeSession({
    qcaText: '先把现状流程画出来，再看每个环节卡在哪里。',
    ttsOptions: { chunks: 6, delayMs: 40, hold: true }
  });
  await session.start();
  asr.emit('final', { text: '怎么开始流程管理？' });
  assert.equal(await waitFor(() => ws.json('audio_start').length === 1), true);
  asr.emit('speech_started');
  asr.emit('partial', { text: '先把现状流程画出来' });
  asr.emit('final', { text: '先把现状流程画出来' });
  await sleep(60);
  assert.equal(ws.json('interrupted').length, 0);
  assert.equal(calls.qca.length, 1);
  session.close('test_done');
});

test('filler utterance does not trigger a model turn', async () => {
  const { session, ws, asr, calls } = makeSession();
  await session.start();
  asr.emit('final', { text: '嗯' });
  await sleep(50);
  assert.equal(calls.qca.length, 0);
  assert.equal(ws.json('user_transcript')[0].ignored, 'filler');
  session.close('test_done');
});

test('client interrupt cancels in-flight turn', async () => {
  const { session, ws, asr } = makeSession({
    qcaText: '这是一段长回答。',
    ttsOptions: { chunks: 6, delayMs: 40, hold: true }
  });
  await session.start();
  asr.emit('final', { text: '讲个长内容' });
  assert.equal(await waitFor(() => ws.json('audio_start').length === 1), true);
  session.onClientMessage(JSON.stringify({ type: 'interrupt' }));
  assert.equal(ws.json('interrupted')[0].reason, 'client_interrupt');
  assert.equal(ws.json('audio_clear').length >= 1, true);
  session.close('test_done');
});

test('simple route uses the same QCA agent in fast mode and starts TTS before the model finishes', async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const { session, ws, asr, calls } = makeSession({
    config: { voiceRoute: { enabled: true, maxChars: 80 } },
    qcaImpl: async ({ message, simple, onText }) => {
      assert.equal(simple, true);
      assert.match(message, /同一个“小詹”数字员工/);
      onText('好的，');
      onText('我马上说。');
      await gate;
      onText('后面还有一句。');
      return { text: '好的，我马上说。后面还有一句。' };
    },
    ttsOptions: { chunks: 1, chunkBytes: 9600 }
  });
  await session.start();
  asr.emit('final', { text: '你好呀' });
  assert.equal(await waitFor(() => calls.tts.length >= 1 && ws.json('audio_start').length === 1), true);
  assert.equal(calls.qca.length, 1);
  assert.equal(calls.qca[0].simple, true);
  release();
  assert.equal(await waitFor(() => ws.json('audio_end').length === 1), true);
  assert.ok(calls.tts.some(call => call.text.includes('我马上说')));
  assert.ok(ws.json('assistant_text').some(item => item.text === '好的，我马上说。后面还有一句。'));
  session.close('test_done');
});

test('same QCA agent routes complex to deep mode and simple mode failure falls back to deep mode', async () => {
  const seen = [];
  const { session, ws, asr, calls } = makeSession({
    config: { voiceRoute: { enabled: true, maxChars: 80 } },
    qcaImpl: async ({ simple }) => {
      seen.push(simple);
      if (simple) throw Object.assign(new Error('fast_mode_down'), { code: 'fast_mode_down' });
      return { text: '复杂问题交给小詹的 Agent 来回答。' };
    }
  });
  await session.start();
  asr.emit('final', { text: '帮我详细分析一下流程管理方案' });
  assert.equal(await waitFor(() => ws.json('audio_end').length === 1), true);
  assert.deepEqual(seen, [false]);
  assert.equal(calls.qca.length, 1);
  assert.equal(calls.qca[0].simple, false);

  assert.equal(await waitFor(() => ws.json('state').some(item => item.state === 'listening')), true);
  asr.emit('final', { text: '你好' });
  assert.equal(await waitFor(() => ws.json('audio_end').length === 2), true);
  assert.deepEqual(seen, [false, true, false]);
  assert.equal(calls.qca.length, 3);
  assert.equal(calls.qca[2].simple, false);
  assert.equal(ws.json('assistant_text').at(-1).text, '复杂问题交给小詹的 Agent 来回答。');
  session.close('test_done');
});

test('playback_ended acknowledgement switches state to listening without waiting for estimated tail', async () => {
  const { session, ws, asr } = makeSession({
    qcaText: '这是一段会播放很久的回答。',
    ttsOptions: { chunks: 2, chunkBytes: 96000 }
  });
  await session.start();
  asr.emit('final', { text: '说一段长的' });
  assert.equal(await waitFor(() => ws.json('audio_end').length === 1), true);
  const turnId = ws.json('audio_end')[0].turnId;
  session.onClientMessage(JSON.stringify({ type: 'playback_ended', turnId }));
  assert.equal(ws.json('state').some(item => item.state === 'listening' && item.turnId === turnId), true);
  assert.equal(session.assistantSpeaking, false);
  session.close('test_done');
});

test('greeting speaks without blocking and user speech interrupts it', async () => {
  const { session, ws, asr } = makeSession({ config: { session: { ...sessionConfig().session, greeting: true } }, ttsOptions: { chunks: 6, delayMs: 40, hold: true } });
  await session.start();
  session.onClientMessage(JSON.stringify({ type: 'start', greet: true }));
  assert.equal(await waitFor(() => ws.json('audio_start').length === 1), true);
  asr.emit('speech_started');
  asr.emit('final', { text: '你好，我有个问题' });
  assert.equal(await waitFor(() => ws.json('assistant_text').some(item => item.text.includes('小詹')), true), true);
  session.close('test_done');
});
