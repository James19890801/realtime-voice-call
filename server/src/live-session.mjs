import WebSocket from 'ws';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { withConceptMetadata } from './glossary.mjs';
import { sanitizeForSpeech } from './voice-profile.mjs';

const WS_OPEN = 1;
const BYTES_PER_MS_24K = 48;
const OUTPUT_VOICE_RMS = 0.004;

function shortId(prefix) {
  return prefix + '_' + randomBytes(6).toString('hex');
}

function parseJson(value) {
  try { return JSON.parse(value); } catch { return null; }
}

function pcmRms16(buffer) {
  if (!buffer || buffer.length < 2) return 0;
  const samples = Math.min(Math.floor(buffer.length / 2), 32768);
  const step = samples > 1024 ? Math.floor(samples / 1024) : 1;
  let sum = 0;
  let count = 0;
  for (let i = 0; i < samples; i += step) {
    const value = buffer.readInt16LE(i * 2) / 32768;
    sum += value * value;
    count++;
  }
  return count ? Math.sqrt(sum / count) : 0;
}

const LIVE_TOOLS = [{
  type: 'function',
  name: 'ask_aipro',
  description: '查询 AI 学习中心的数据与业务信息，包括本人报名记录、学习档案、课程、笔记、社区/情报，或需要调用 AI 私塾 CLI、知识库与业务工具的复杂问题。只要用户在问真实数据、个人记录、课程内容或需要查资料，必须调用本工具，不要猜测。',
  parameters: {
    type: 'object',
    properties: {
      question: { type: 'string', description: '用户完整问题或要查询的业务目标，保留姓名/时间等关键信息。' }
    },
    required: ['question'],
    additionalProperties: false
  }
}];

export class VoiceCallLiveSession {
  constructor({
    ws, config, sessionId, ip = 'unknown', metrics, logger = () => {}, now = Date.now,
    profile = null, aiproContext = null, deps = {}
  }) {
    this.ws = ws;
    this.config = config;
    this.sessionId = sessionId;
    this.ip = ip;
    this.metrics = metrics;
    this.logger = logger;
    this.now = now;
    this.deps = deps;
    this.profile = profile && profile.id ? {
      id: String(profile.id).slice(0, 100),
      name: String(profile.name || '').slice(0, 60),
      adminEligible: profile.adminEligible === true
    } : null;
    this.aiproContext = aiproContext || null;
    this.profileContext = '';
    this.profileContextPromise = null;
    this.upstream = null;
    this.upstreamReady = false;
    this.closed = false;
    this.started = false;
    this.greeted = false;
    this.turnCount = 0;
    this.history = [];
    this.assistant = null;
    this.user = { text: '', timer: null };
    this.outputEndTimer = null;
    this.toolPending = 0;
    this.timers = [];
    this.micPeakWindow = [];
    this.noiseFloorRms = 0;
    this.lastPartialSentAt = 0;
    this.sessionStartedAt = this.now();
    this.maxCallMs = this.config.session?.maxCallMs || 900_000;
    this.suppressUserUntil = 0;
    this.playbackGuardUntil = 0;
    this.gateStartedAt = 0;
    this.gateEchoBaseline = 0;
    this.gateLoudFrames = 0;
    this.bargeFrames = [];
    this.discardOutput = false;
    this.discardOutputUntil = 0;
    this.seenToolCalls = new Set();
    this.seenDelegations = new Set();
    this.greetingTurnId = null;
    this.greetingTimer = null;
  }

  async start() {
    if (this.started) return;
    this.started = true;
    this.prefetchProfileContext();
    await this.connectUpstream();
    this.sendJson({
      type: 'ready', sessionId: this.sessionId,
      inputSampleRate: 16000, outputSampleRate: 24000, format: 'pcm16',
      engine: 'qwen-audio-live',
      limits: {
        maxCallMs: this.maxCallMs,
        maxTurns: this.config.session?.maxTurns || 60,
        maxAnswerChars: this.config.session?.maxAnswerChars || 400
      }
    });
    const durationTimer = setTimeout(() => {
      this.finishWithMessage('max_duration', '这次通话时间到了，我先挂断，需要再找我。');
    }, this.maxCallMs);
    durationTimer.unref?.();
    this.timers.push(durationTimer);
  }

  prefetchProfileContext() {
    if (this.profileContextPromise) return this.profileContextPromise;
    if (!this.profile?.id || typeof this.deps.loadProfileContext !== 'function') {
      this.profileContextPromise = Promise.resolve('');
      return this.profileContextPromise;
    }
    const started = this.now();
    this.profileContextPromise = Promise.resolve()
      .then(() => this.deps.loadProfileContext(this.profile))
      .then((text) => {
        this.profileContext = typeof text === 'string' ? text.trim().slice(0, 3500) : '';
        this.logger(JSON.stringify({ event: 'profile_context_loaded', session: this.sessionId.slice(0, 12), engine: 'live', chars: this.profileContext.length, ms: this.now() - started }));
        return this.profileContext;
      })
      .catch(() => '');
    return this.profileContextPromise;
  }

  buildInstructions() {
    const persona = String(this.config.persona || '').trim();
    const rules = String(this.config.voiceRules || '').trim();
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(this.now()));
    const identity = this.profile?.name
      ? `本次通话已通过 AI 学习中心姓名+手机号验证，来电人本人是：${this.profile.name}。可以自然称呼对方，但不要主动念出手机号、验证方式或系统信息。`
      : '本次通话来自公开语音入口，不继承微信主人身份。';
    const delivery = [
      '你是全双工实时语音前台：像真人打电话一样自然口语，可以有短停顿、思考感、自然的“嗯/我想一下/我查一下”等过渡，偶尔口语化修正也可以，但不要播音腔、不要长篇大论；默认1到2句、尽量不超过60字，用户明确要求详细时才展开。',
      '涉及 AI 学习中心真实数据、本人报名/学习记录/课程/笔记、测评统计、社区情报，或需要查业务系统/知识库时，必须先调用 ask_aipro 工具，把用户完整问题放入 question；可以先自然说“我查一下”，等工具结果回来再回答。没有工具结果绝不猜测数字或声称已查到。',
      '不要执行写入、删除、发消息、创建任务或改配置操作；不要查询或披露他人隐私、手机号、聊天记录。工具失败或权限不足时如实说明，不让用户重复授权。',
      '与微信用同一个“小詹”数字员工身份；保持人设、业务边界与知识准确。'
    ].join('\n');
    return [persona, rules, identity, this.profileContext, delivery, `当前北京时间：${date}。`].filter(Boolean).join('\n\n').slice(0, 30000);
  }

  async connectUpstream() {
    const live = this.config.live || {};
    const apiKey = this.config.tts?.apiKey || this.config.asr?.apiKey || '';
    if (!apiKey) throw Object.assign(Error('live_api_key_missing'), { code: 'live_api_key_missing' });
    const WebSocketImpl = this.deps.LiveWebSocket || WebSocket;
    const ws = new WebSocketImpl(live.url || 'wss://maas.qianwenaiapi.com/api-ws/v1/live?model=qwen-audio-3.1-live', {
      headers: { Authorization: 'Bearer ' + apiKey, 'user-agent': 'aipro-voice-call/live' },
      handshakeTimeout: 8000
    });
    this.upstream = ws;
    ws.on('message', (data) => this.onUpstreamMessage(data));
    ws.on('close', (code, reason) => {
      if (this.closed) return;
      this.logger(JSON.stringify({ event: 'live_upstream_closed', session: this.sessionId.slice(0, 12), code, reason: String(reason || '').slice(0, 80) }));
      this.finishWithMessage('upstream_closed', '通话连接已断开，请重新开始。');
    });
    ws.on('error', (error) => {
      if (this.closed) return;
      this.logger(JSON.stringify({ event: 'live_upstream_error', session: this.sessionId.slice(0, 12), code: String(error?.code || error?.message || 'error').slice(0, 60) }));
    });
    await new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => { if (!settled) { settled = true; reject(Object.assign(Error('live_connect_timeout'), { code: 'live_connect_timeout' })); } }, 10000);
      const done = (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        error ? reject(error) : resolve();
      };
      ws.once('open', () => {
        ws.send(JSON.stringify({
          type: 'session.update', event_id: 'evt_init_' + shortId('e'),
          session: {
            model: live.frontModel || 'qwen-audio-4.0-realtime-preview',
            modalities: ['text', 'audio'],
            voice: live.voice || 'wulong',
            instructions: this.buildInstructions(),
            turn_detection: { type: 'duplex' },
            input_audio_format: 'pcm',
            output_audio_format: 'pcm',
            delegation: { type: 'client' },
            tools: LIVE_TOOLS
          }
        }));
      });
      ws.on('message', (data) => {
        const ev = parseJson(String(data));
        if (!ev) return;
        if (ev.type === 'session.updated') {
          this.upstreamReady = true;
          this.logger(JSON.stringify({ event: 'live_session_ready', session: this.sessionId.slice(0, 12), model: ev.session?.model || live.frontModel, voice: live.voice || 'wulong' }));
          done();
        } else if (ev.type === 'error' && !this.upstreamReady) {
          done(Object.assign(Error(ev.error?.message || 'live_session_error'), { code: ev.error?.code || 'live_session_error' }));
        }
      });
      ws.once('error', (error) => done(error));
      ws.once('close', (code) => { if (!this.upstreamReady) done(Object.assign(Error('live_closed_' + code), { code: 'live_closed' })); });
    });
  }

  sendUpstream(payload) {
    if (!this.upstream || this.upstream.readyState !== WS_OPEN) return false;
    try { this.upstream.send(JSON.stringify(payload)); return true; } catch { return false; }
  }

  sendJson(payload) {
    if (!this.ws || this.ws.readyState !== WS_OPEN) return;
    try { this.ws.send(JSON.stringify(payload)); } catch {}
  }

  sendBinary(buffer) {
    if (!this.ws || this.ws.readyState !== WS_OPEN) return;
    try { this.ws.send(buffer, { binary: true }); } catch {}
  }

  setState(state, hint) {
    this.sendJson({ type: 'state', state, ...(hint ? { hint } : {}) });
  }

  recentMicPeak() {
    const now = this.now();
    while (this.micPeakWindow.length && now - this.micPeakWindow[0].at > 1600) this.micPeakWindow.shift();
    let peak = 0;
    for (const item of this.micPeakWindow) if (item.rms > peak) peak = item.rms;
    return peak;
  }

  bargeLoud() {
    const peak = this.recentMicPeak();
    const threshold = Math.max(Number(this.config.session?.bargeLoudRms ?? 0.16), Number(this.noiseFloorRms || 0) * Number(this.config.session?.bargeNoiseMultiplier ?? 2));
    return peak >= threshold;
  }

  isInputGated() {
    const now = this.now();
    if (this.playbackGuardUntil && now < this.playbackGuardUntil) return true;
    return !!(this.assistant && (this.assistant.audioStarted || this.assistant.text));
  }

  updateGateBaseline(rms) {
    if (rms > (this.gateEchoBaseline || 0)) this.gateEchoBaseline = rms;
  }

  handleGatedAudio(chunk, rms, now) {
    const speaking = !!(this.assistant && this.assistant.audioStarted);
    if (!speaking) return;
    if (now - (this.gateStartedAt || now) < 500) {
      this.updateGateBaseline(rms);
      return;
    }
    const baseline = this.gateEchoBaseline || 0;
    const absMin = Number(this.config.session?.bargeLoudRms ?? 0.16);
    const threshold = Math.max(absMin, baseline * 2);
    if (rms >= threshold) {
      this.gateLoudFrames++;
      this.bargeFrames.push(chunk);
      if (this.bargeFrames.length > 8) this.bargeFrames.shift();
      if (this.gateLoudFrames >= 3) this.triggerLoudBarge(now);
      return;
    }
    this.gateLoudFrames = 0;
    this.bargeFrames = [];
    this.updateGateBaseline(rms);
  }

  triggerLoudBarge(now) {
    const assistant = this.assistant;
    if (!assistant) return;
    const buffered = this.bargeFrames;
    this.bargeFrames = [];
    this.gateLoudFrames = 0;
    this.gateEchoBaseline = 0;
    this.gateStartedAt = 0;
    this.discardOutput = true;
    this.discardOutputUntil = now + 4000;
    this.playbackGuardUntil = now + 260;
    this.resetAssistantForBarge();
    this.sendJson({ type: 'audio_clear', reason: 'barge_in' });
    this.sendJson({ type: 'interrupted', turnId: assistant.turnId || null, reason: 'barge_in' });
    this.setState('listening', '好，你说。');
    this.logger(JSON.stringify({ event: 'live_barge_loud', session: this.sessionId.slice(0, 12), frames: buffered.length }));
    if (this.upstreamReady) {
      for (const frame of buffered) {
        this.sendUpstream({ type: 'session.input_audio.append', audio: frame.toString('base64') });
      }
    }
  }

  onAudio(buffer) {
    if (this.closed) return;
    const chunk = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
    if (!chunk.length || chunk.length > 64 * 1024) return;
    const rms = pcmRms16(chunk);
    const now = this.now();
    if (rms > 0) {
      this.micPeakWindow.push({ at: now, rms });
      while (this.micPeakWindow.length && now - this.micPeakWindow[0].at > 1600) this.micPeakWindow.shift();
      this.noiseFloorRms = this.noiseFloorRms ? Math.min(0.12, this.noiseFloorRms * 0.998 + rms * 0.002) : rms;
    }
    if (this.isInputGated()) {
      this.handleGatedAudio(chunk, rms, now);
      return;
    }
    if (this.upstreamReady) {
      this.sendUpstream({ type: 'session.input_audio.append', audio: chunk.toString('base64') });
    }
  }

  onClientMessage(raw) {
    if (this.closed) return;
    const message = parseJson(Buffer.isBuffer(raw) ? raw.toString('utf8') : String(raw));
    if (!message || typeof message !== 'object') return;
    const type = message.type;
    if (type === 'start') {
      if (message.greet !== false && !this.greeted && this.config.session?.greeting !== false) {
        this.greeted = true;
        if (!this.playStaticGreeting()) this.sendGreetingTrigger();
      }
      return;
    }
    if (type === 'interrupt') {
      const now = this.now();
      const turnId = this.assistant?.turnId || null;
      this.resetAssistantForBarge();
      if (this.greetingTurnId) {
        this.greetingTurnId = null;
        if (this.greetingTimer) { clearTimeout(this.greetingTimer); this.greetingTimer = null; }
      }
      this.discardOutput = true;
      this.discardOutputUntil = now + 4000;
      this.playbackGuardUntil = now + 180;
      this.sendJson({ type: 'audio_clear', reason: 'client_interrupt' });
      this.sendJson({ type: 'interrupted', turnId, reason: 'client_interrupt' });
      this.setState('listening', '好，你说。');
      return;
    }
    if (type === 'playback_ended') {
      const now = this.now();
      this.playbackGuardUntil = Math.min(this.playbackGuardUntil || Infinity, now + 220);
      this.gateEchoBaseline = 0;
      this.gateLoudFrames = 0;
      this.bargeFrames = [];
      if (this.greetingTurnId) {
        this.greetingTurnId = null;
        if (this.greetingTimer) { clearTimeout(this.greetingTimer); this.greetingTimer = null; }
        this.setState('listening', '我在听，继续说。');
      }
      return;
    }
    if (type === 'stop' || type === 'end') { this.close('client_hangup'); return; }
    if (type === 'ping') { this.sendJson({ type: 'pong', at: this.now() }); return; }
  }

  playStaticGreeting() {
    const file = this.config.live?.greetingAudioPath;
    if (!file) return false;
    let pcm;
    try { pcm = readFileSync(file); } catch { return false; }
    if (!pcm.length || pcm.length % 2) return false;
    const now = this.now();
    const turnId = shortId('greet');
    const text = String(this.config.live?.greetingText || '嗯，在的在的，你说，我听着呢。');
    const durationMs = Math.ceil(pcm.length / BYTES_PER_MS_24K);
    this.greetingTurnId = turnId;
    this.playbackGuardUntil = now + durationMs + 600;
    this.sendJson(withConceptMetadata({ type: 'assistant_text', turnId, text, final: true, lang: 'zh' }));
    this.sendJson({ type: 'audio_start', turnId, sampleRate: 24000 });
    this.setState('speaking');
    for (let offset = 0; offset < pcm.length; offset += 7680) {
      this.sendBinary(pcm.subarray(offset, Math.min(offset + 7680, pcm.length)));
    }
    this.sendJson({ type: 'audio_end', turnId });
    if (this.greetingTimer) clearTimeout(this.greetingTimer);
    this.greetingTimer = setTimeout(() => {
      this.greetingTimer = null;
      if (this.closed || this.greetingTurnId !== turnId) return;
      this.greetingTurnId = null;
      this.setState('listening', '我在听，继续说。');
      this.playbackGuardUntil = Math.min(this.playbackGuardUntil || Infinity, this.now() + 220);
    }, durationMs + 250);
    this.greetingTimer.unref?.();
    this.logger(JSON.stringify({ event: 'live_static_greeting', session: this.sessionId.slice(0, 12), ms: durationMs }));
    return true;
  }

  sendGreetingTrigger() {
    const file = this.config.live?.greetingTriggerPath;
    if (!file) return;
    let pcm;
    try { pcm = readFileSync(file); } catch { return; }
    if (!pcm.length) return;
    this.suppressUserUntil = this.now() + Math.ceil(pcm.length / 32) + 1500;
    (async () => {
      for (let offset = 0; offset < pcm.length && !this.closed; offset += 1280) {
        if (!this.upstreamReady) break;
        this.sendUpstream({ type: 'session.input_audio.append', audio: pcm.subarray(offset, Math.min(offset + 1280, pcm.length)).toString('base64') });
        await new Promise((resolve) => setTimeout(resolve, 40));
      }
    })().catch(() => {});
  }

  onUpstreamMessage(raw) {
    if (this.closed) return;
    const ev = parseJson(String(raw));
    if (!ev || typeof ev.type !== 'string') return;
    switch (ev.type) {
      case 'session.input_transcript.delta':
        this.onUserDelta(ev.delta || '');
        break;
      case 'session.output_transcript.delta':
        this.onAssistantDelta(ev.delta || '');
        break;
      case 'session.output_audio.delta':
        this.onOutputAudio(ev.delta || '');
        break;
      case 'session.event':
        this.handleFunctionEvent(ev.event).catch(() => {});
        break;
      case 'session.delegation.created':
        this.handleDelegation(ev).catch(() => {});
        break;
      case 'session.closed':
        if (!this.closed) {
          this.logger(JSON.stringify({ event: 'live_session_closed', session: this.sessionId.slice(0, 12), reason: ev.reason || 'closed', seconds: ev.usage?.seconds }));
          this.finishWithMessage(ev.reason || 'closed', '通话已结束，想聊随时再打给我。');
        }
        break;
      case 'error':
        this.logger(JSON.stringify({ event: 'live_session_error', session: this.sessionId.slice(0, 12), code: String(ev.error?.code || ev.error?.type || 'error').slice(0, 60) }));
        break;
      default:
        break;
    }
  }

  onUserDelta(delta) {
    if (!delta) return;
    if (this.now() < this.suppressUserUntil) return;
    this.discardOutput = false;
    this.discardOutputUntil = 0;
    this.user.text += delta;
    if (this.user.text.length > 1500) this.user.text = this.user.text.slice(-1500);
    if (this.user.timer) clearTimeout(this.user.timer);
    this.sendJson({ type: 'user_transcript_partial', text: this.user.text.slice(0, 400) });
    this.user.timer = setTimeout(() => this.finalizeUser(), 650);
    this.user.timer.unref?.();
  }

  finalizeUser() {
    if (this.user.timer) { clearTimeout(this.user.timer); this.user.timer = null; }
    const text = sanitizeForSpeech(this.user.text);
    this.user.text = '';
    if (!text) return;
    this.turnCount++;
    this.history.push({ role: 'user', content: text });
    if (this.history.length > 40) this.history.shift();
    this.sendJson({ type: 'user_transcript', text, final: true });
  }

  onAssistantDelta(delta) {
    if (!delta) return;
    if (this.discardOutput) {
      if (this.now() <= this.discardOutputUntil) return;
      this.discardOutput = false;
    }
    this.finalizeUser();
    if (!this.assistant) this.assistant = {
      turnId: shortId('turn'), text: '', audioStarted: false, startedAt: this.now(),
      lastOutputAt: this.now(), firstAudioAt: null, audioBytes: 0
    };
    this.assistant.text += delta;
    this.assistant.lastOutputAt = this.now();
    const now = this.now();
    if (now - this.lastPartialSentAt >= 80) {
      this.lastPartialSentAt = now;
      this.sendJson({ type: 'assistant_text', turnId: this.assistant.turnId, text: this.assistant.text.slice(0, 1200), final: false, lang: 'zh' });
    }
    this.scheduleOutputEnd(600);
  }

  onOutputAudio(delta) {
    if (!delta) return;
    if (this.discardOutput) {
      if (this.now() <= this.discardOutputUntil) return;
      this.discardOutput = false;
    }
    let pcm;
    try { pcm = Buffer.from(delta, 'base64'); } catch { return; }
    if (!pcm.length) return;
    const now = this.now();
    const voiced = pcmRms16(pcm) >= OUTPUT_VOICE_RMS;
    if (!this.assistant?.audioStarted) {
      if (!voiced) return;
      this.finalizeUser();
      this.assistant = {
        turnId: shortId('turn'), text: this.assistant?.text || '', audioStarted: true, startedAt: this.assistant?.startedAt || now,
        lastOutputAt: now, firstAudioAt: now, audioBytes: 0
      };
      this.gateStartedAt = now;
      this.gateEchoBaseline = 0;
      this.gateLoudFrames = 0;
      this.bargeFrames = [];
      this.sendJson({ type: 'audio_start', turnId: this.assistant.turnId, sampleRate: 24000 });
      this.setState('speaking');
      this.logger(JSON.stringify({
        event: 'live_first_audio', session: this.sessionId.slice(0, 12),
        ms: this.assistant.firstAudioAt - this.assistant.startedAt
      }));
    }
    // Forward every chunk after audio_start to preserve timing and avoid splicing words.
    this.assistant.audioBytes += pcm.length;
    this.sendBinary(pcm);
    if (voiced) {
      this.assistant.lastOutputAt = now;
      this.scheduleOutputEnd(800);
    }
  }

  resetAssistantForBarge() {
    this.gateLoudFrames = 0;
    this.bargeFrames = [];
    this.gateEchoBaseline = 0;
    this.gateStartedAt = 0;
    if (this.outputEndTimer) { clearTimeout(this.outputEndTimer); this.outputEndTimer = null; }
    this.assistant = null;
  }

  cancelOutputEnd() {
    if (this.outputEndTimer) { clearTimeout(this.outputEndTimer); this.outputEndTimer = null; }
  }

  scheduleOutputEnd(delay) {
    this.cancelOutputEnd();
    this.outputEndTimer = setTimeout(() => {
      this.outputEndTimer = null;
      if (this.closed || this.toolPending > 0) return;
      const assistant = this.assistant;
      if (!assistant) return;
      if (this.now() - assistant.lastOutputAt < delay - 60) {
        this.scheduleOutputEnd(delay);
        return;
      }
      this.finalizeAssistant();
    }, delay);
    this.outputEndTimer.unref?.();
  }

  finalizeAssistant() {
    this.cancelOutputEnd();
    const assistant = this.assistant;
    if (!assistant) return;
    this.assistant = null;
    const text = sanitizeForSpeech(assistant.text || '');
    if (text) {
      this.history.push({ role: 'assistant', content: text });
      if (this.history.length > 40) this.history.shift();
      this.sendJson(withConceptMetadata({
        type: 'assistant_text', turnId: assistant.turnId, text, final: true, lang: 'zh'
      }));
    }
    if (assistant.audioStarted) {
      const now = this.now();
      this.playbackGuardUntil = now + Math.max(900, Number(this.config.session?.echoGuardMs ?? 700));
      this.gateEchoBaseline = 0;
      this.gateLoudFrames = 0;
      this.bargeFrames = [];
      this.sendJson({ type: 'audio_end', turnId: assistant.turnId });
      this.setState('listening', '我在听，继续说。');
    }
    try {
      this.metrics?.record({
        sessionId: this.sessionId, turnId: assistant.turnId, startedAt: assistant.startedAt,
        totalMs: this.now() - assistant.startedAt, lang: 'zh',
        answerChars: text.length, audioMs: Math.round(assistant.audioBytes / BYTES_PER_MS_24K),
        error: null
      });
    } catch {}
  }

  async handleFunctionEvent(inner) {
    const item = inner?.item;
    if (!item || item.type !== 'function_call') return;
    const name = String(item.name || '');
    const callId = String(item.call_id || '');
    if (!callId || this.seenToolCalls.has(callId)) return;
    this.seenToolCalls.add(callId);
    if (this.seenToolCalls.size > 128) this.seenToolCalls.delete(this.seenToolCalls.values().next().value);
    const args = parseJson(item.arguments || '{}') || {};
    this.toolPending++;
    this.cancelOutputEnd();
    this.setState('thinking', '我查一下，稍等。');
    const started = this.now();
    this.logger(JSON.stringify({ event: 'live_tool_call', session: this.sessionId.slice(0, 12), tool: name }));
    let output;
    if (name === 'ask_aipro') {
      output = await this.answerWithAipro(String(args.question || '').slice(0, 1000));
    } else {
      output = '这个工具当前不可用。';
    }
    this.logger(JSON.stringify({ event: 'live_tool_result', session: this.sessionId.slice(0, 12), ms: this.now() - started, chars: output.length }));
    this.sendUpstream({
      type: 'session.item.create', event_id: shortId('evt_tool'),
      item: { type: 'function_call_output', call_id: callId, output: String(output).slice(0, 4000) }
    });
    this.toolPending = Math.max(0, this.toolPending - 1);
    if (this.toolPending === 0 && !this.assistant) this.setState('thinking', '马上告诉你。');
  }

  async handleDelegation(ev) {
    const delegationId = ev?.delegation_id;
    const eventKey = ev?.event_id || '';
    const summary = String(ev?.summary || ev?.context?.summary || '').slice(0, 1000);
    if (!delegationId || !summary) return;
    if (eventKey && this.seenDelegations.has(eventKey)) return;
    if (eventKey) {
      this.seenDelegations.add(eventKey);
      if (this.seenDelegations.size > 128) this.seenDelegations.delete(this.seenDelegations.values().next().value);
    }
    this.toolPending++;
    this.cancelOutputEnd();
    this.setState('thinking', '我查一下，稍等。');
    const started = this.now();
    this.logger(JSON.stringify({ event: 'live_delegation', session: this.sessionId.slice(0, 12), chars: summary.length }));
    const output = await this.answerWithAipro(summary);
    this.logger(JSON.stringify({ event: 'live_delegation_result', session: this.sessionId.slice(0, 12), ms: this.now() - started, chars: output.length }));
    this.sendUpstream({
      type: 'session.commentary.append', event_id: shortId('evt_comment'), delegation_id: delegationId,
      content: String(output).slice(0, 4000)
    });
    this.toolPending = Math.max(0, this.toolPending - 1);
  }

  async answerWithAipro(question) {
    if (!question?.trim()) return '请再说一下要查询什么。';
    if (!this.aiproContext?.environmentVariables?.AIPRO_CAPABILITY) {
      return '当前账号尚未绑定可查询的微信学习身份，暂时查不了个人学习中心数据；可以继续聊公开知识，绑定本人微信后就能查询本人记录。';
    }
    if (!this.config.qcaBrain?.answer) return '查询服务暂时不可用，请稍后再试。';
    await Promise.race([
      this.profileContextPromise || Promise.resolve(''),
      new Promise((resolve) => { const t = setTimeout(resolve, 500); t.unref?.(); })
    ]);
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(this.now()));
    const message = [
      '[语音前台工具查询] 来电人已通过 AI 学习中心姓名+手机号验证，服务端已按真实微信绑定关系签发短时只读凭证。',
      this.profile?.name ? `来电人本人：${this.profile.name}。` : '',
      '请直接使用可用工具查询并给出简洁准确的中文结果；优先使用 aipro CLI 只读命令（先 aipro doctor --json 核验；本人报名 aipro enrollments mine --json；本人档案 aipro member identity --json；课程/笔记/社区/管理员只读统计按实际权限执行）。命令单独执行，不拼接 shell、管道或重定向。',
      '不得查询他人隐私、不得写入/删除/修改/发送/创建任务/改配置；工具失败或权限不足如实说明，不编造数字。',
      `当前北京时间：${date}。`,
      `查询问题：${question}`
    ].filter(Boolean).join('\n');
    try {
      const result = await this.config.qcaBrain.answer({
        message,
        context: {
          persona: this.config.persona || '',
          rules: this.config.voiceRules || '',
          profile: this.profileContext || '',
          thread: this.history.slice(-12).map((item) => (item.role === 'user' ? '用户：' : '小詹：') + item.content).join('\n')
        },
        policyDigest: this.config.policyDigest,
        simple: false,
        keepSession: false,
        environmentVariables: this.aiproContext.environmentVariables,
        toolParameterContext: this.aiproContext.principal
      });
      const text = String(result?.text || '').trim();
      return text || '没有查到明确结果。';
    } catch (error) {
      this.logger(JSON.stringify({ event: 'live_tool_query_failed', session: this.sessionId.slice(0, 12), code: String(error?.code || error?.message || 'error').slice(0, 60) }));
      return '查询没有完成，目前无法确认结果。';
    }
  }

  finishWithMessage(reason, text) {
    if (this.closed) return;
    this.sendJson({ type: 'ended', reason });
    this.close(reason);
  }

  close(reason = 'closed') {
    if (this.closed) return;
    this.closed = true;
    for (const timer of this.timers) { try { clearTimeout(timer); clearInterval(timer); } catch {} }
    this.timers = [];
    if (this.user.timer) clearTimeout(this.user.timer);
    if (this.greetingTimer) { clearTimeout(this.greetingTimer); this.greetingTimer = null; }
    this.cancelOutputEnd();
    try {
      if (this.upstream && this.upstream.readyState === WS_OPEN) {
        this.upstream.send(JSON.stringify({ type: 'session.close', event_id: 'evt_close_' + shortId('e') }));
      }
    } catch {}
    try { this.upstream?.close(); } catch {}
    this.upstream = null;
    try { this.ws?.close?.(1000, reason); } catch {}
    this.deps.onClose?.(this, reason);
  }
}
