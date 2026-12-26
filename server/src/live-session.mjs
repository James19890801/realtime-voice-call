import WebSocket from 'ws';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { withConceptMetadata } from './glossary.mjs';
import { sanitizeForSpeech } from './voice-profile.mjs';
import { echoLikelihood } from './echo.mjs';
import { getMaterialContext, buildMaterialWiki, queryMaterialWiki } from './material-reader.mjs';
import { isExplicitDrawRequest, isExplicitClearVisualRequest, isPureSmallTalk, isVisualBackRequest, isVisualTopicSwitch } from './visual-planner.mjs';
import { sanitizePersonaForVoice, buildVoiceVisualRules, detectRedirectOrRefusal, VOICE_VISUAL_DIRECTIVE } from './voice-prompts.mjs';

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
  description: '后台同一位“小詹”Agent 的总入口，拥有完整人设、挂载技能、知识库和只读业务工具。凡是涉及流程管理、AI 产品、课程知识、专业方法、个人记录、业务数据、知识库/技能查询，或你无法百分百确认的问题，都必须调用本工具，把用户完整问题交给后台 Agent 回答；不要自行编造或简化专业答案。',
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
    this.transcript = [];
    this.assistant = null;
    this.user = { text: '', timer: null, stubSent: false };
    this.outputEndTimer = null;
    this.toolPending = 0;
    this.toolUsedThisTurn = false;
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
    this.outputRmsWindow = [];
    this.turnEchoPeakRms = 0;
    this.sessionEchoPeakRms = 0;
    this.sessionEchoGain = 0;
    this.echoCalibratedLogged = false;
    this.interruptedAt = 0;
    this.interruptedText = '';
    this.lastDiscardedVoicedAt = 0;
    this.bargeUserSpoke = false;
    this.discardOutput = false;
    this.discardOutputUntil = 0;
    this.seenToolCalls = new Set();
    this.seenDelegations = new Set();
    this.greetingTurnId = null;
    this.greetingTimer = null;
    this.greetingSendTimer = null;
    this.greetingPcm = null;
    this.greetingOffset = 0;
    this.greetingStartedAt = 0;
    this.toolQcaSessionId = '';
    this.toolQcaLastEventId = '';
    this.visualEpoch = 0;
    this.lastActivityAt = this.now();
    this.idleTimeoutMs = Number(this.config.session?.idleTimeoutMs || 180_000);
    this.toolController = null;
    this.pendingVisualPromise = null;
    this.pendingVisualQuestion = '';
    this.pendingVisualController = null;
    this.pendingVisualLatest = null;
    this.pendingVisualTurn = '';
    this.pendingVisualPhase = '';
    this.pendingVisualInFlight = false;
    this.currentVisual = null;
    this.currentVisualPayload = null;
    this.visualStack = [];
    this.lastVisualRefinedAt = 0;
    this.callMode = 'chat';
    this.meeting = { active: false, paused: false, startedAt: 0, endedAt: 0, segments: [] };
    this.meetingEpoch = 0;
    this.meetingSummaryBusy = false;
    this.materials = [];
    this.listenVisualBusy = false;
    this.listenVisualLastSuccessAt = 0;
    this.listenVisualLastChars = 0;
    this.listenVisualNextAllowedAt = 0;
    this.listenVisualController = null;
  }

  async start() {
    if (this.started) return;
    this.started = true;
    this.prefetchProfileContext();
    try {
      await this.connectUpstream();
    } catch (error) {
      this.logger(JSON.stringify({ event: 'live_upstream_retry', session: this.sessionId.slice(0, 12), code: String(error?.code || error?.message || 'error').slice(0, 60) }));
      const oldUpstream = this.upstream;
      this.upstream = null;
      this.upstreamReady = false;
      try { oldUpstream?.close(); } catch {}
      await new Promise((resolve) => setTimeout(resolve, 350));
      if (this.closed) return;
      await this.connectUpstream();
    }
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
    const idleTimer = setInterval(() => {
      if (this.closed) return;
      if (this.now() - this.lastActivityAt > this.idleTimeoutMs && !this.assistant && !this.toolPending && !this.greetingTurnId) {
        this.finishWithMessage('idle_timeout', '好久没听到声音，我先挂断，需要再找我。');
      }
    }, 15_000);
    idleTimer.unref?.();
    this.timers.push(idleTimer);
    const listenVisualTimer = setInterval(() => this.maybePlanListenVisual(), 1000);
    listenVisualTimer.unref?.();
    this.timers.push(listenVisualTimer);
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
    const persona = sanitizePersonaForVoice(this.config.persona || '').trim();
    const rules = buildVoiceVisualRules(String(this.config.voiceRules || '').trim());
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(this.now()));
    const verifiedName = String(this.profile?.name || '').trim()
      || (/\[已验证本人\]\s*姓名：([^。\n]+)/.exec(this.profileContext || '')?.[1] || '').trim();
    const identity = verifiedName
      ? `本次通话已通过 学习中心姓名+手机号验证，来电人本人是：${verifiedName}。可以自然称呼对方；如果对方问“我是谁/你知道我是谁吗/当前登录的是谁”，直接说出这个姓名，不要说自己不知道或未绑定。不要主动念出手机号、验证方式或系统信息。`
      : '本次通话尚未通过姓名+手机号验证，个人数据范围受限；公开知识、课程和专业问题照常直接回答。';
    const delivery = [
      '你是全双工实时语音前台，只负责自然听、说、衔接、追问和工具协调；你与各渠道的“小詹”是同一个数字员工，后台是同一位拥有完整人设、技能和知识库的 Agent。',
      '凡是涉及流程管理、AI 产品、课程知识、专业方法、个人记录、业务数据、知识库/技能查询，或任何需要准确回答、你不确定的问题，必须先调用 ask_aipro，把用户完整问题放入 question，交给后台小詹 Agent 回答；可以先自然说“我查一下”，拿到结果后用自然口语转述。不要自己另编专业答案，绝不猜测数字或声称已查到。寒暄、确认、追问和过渡语可以自己说。',
      '像真人打电话一样自然口语，可以有短停顿、思考感和自然的“嗯/我想一下/我查一下”，但不要播音腔、不要长篇大论；默认1到2句、尽量不超过60字，用户明确要求详细或问题本身需要展开时才适当展开。',
      VOICE_VISUAL_DIRECTIVE,
      '用户要求画图、画流程、画架构、画导图时，必须调用 ask_aipro 获取结构化内容，前端会自动渲染图形；绝不能说画不了图、不能让用户去微信或联系其他人。',
      '不要执行写入、删除、发消息、创建任务或改配置操作；不要查询或披露他人隐私、手机号、聊天记录。工具失败或权限不足时如实说明，不让用户重复授权。'
    ].join('\n');
    const materialContext = this.buildMaterialContext('', 2500);
    return [persona, rules, identity, this.profileContext, delivery, materialContext, `当前北京时间：${date}。`].filter(Boolean).join('\n\n').slice(0, 30000);
  }

  async connectUpstream() {
    const live = this.config.live || {};
    const apiKey = this.config.tts?.apiKey || this.config.asr?.apiKey || '';
    if (!apiKey) throw Object.assign(Error('live_api_key_missing'), { code: 'live_api_key_missing' });
    const WebSocketImpl = this.deps.LiveWebSocket || WebSocket;
    const ws = new WebSocketImpl(live.url || 'wss://maas.qianwenaiapi.com/api-ws/v1/live?model=qwen-audio-3.1-live', {
      headers: { Authorization: 'Bearer ' + apiKey, 'user-agent': 'voice-call/live' },
      handshakeTimeout: 8000
    });
    this.upstream = ws;
    ws.on('message', (data) => { if (this.upstream === ws && this.upstreamReady) this.onUpstreamMessage(data); });
    ws.on('close', (code, reason) => {
      if (this.closed || this.upstream !== ws) return;
      this.logger(JSON.stringify({ event: 'live_upstream_closed', session: this.sessionId.slice(0, 12), code, reason: String(reason || '').slice(0, 80) }));
      this.finishWithMessage('upstream_closed', '通话连接已断开，请重新开始。');
    });
    ws.on('error', (error) => {
      if (this.closed || this.upstream !== ws) return;
      this.logger(JSON.stringify({ event: 'live_upstream_error', session: this.sessionId.slice(0, 12), code: String(error?.code || error?.message || 'error').slice(0, 60) }));
    });
    await new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => { if (!settled) { settled = true; reject(Object.assign(Error('live_connect_timeout'), { code: 'live_connect_timeout' })); } }, 10000);
      const desiredVoice = live.voice || 'wulong';
      let voiceFixSent = false;
      const onHandshake = (data) => {
        const ev = parseJson(String(data));
        if (!ev) return;
        if (ev.type === 'session.updated') {
          const actualVoice = ev.session?.voice || '';
          if (actualVoice && actualVoice !== desiredVoice && !voiceFixSent) {
            voiceFixSent = true;
            this.logger(JSON.stringify({ event: 'live_voice_mismatch_retry', session: this.sessionId.slice(0, 12), actualVoice, desiredVoice }));
            ws.send(JSON.stringify({
              type: 'session.update', event_id: 'evt_voice_' + shortId('e'),
              session: { voice: desiredVoice }
            }));
            return;
          }
          this.upstreamReady = true;
          this.logger(JSON.stringify({ event: 'live_session_ready', session: this.sessionId.slice(0, 12), model: ev.session?.model || live.frontModel, voice: actualVoice || desiredVoice }));
          done();
        } else if (ev.type === 'error' && !this.upstreamReady) {
          done(Object.assign(Error(ev.error?.message || 'live_session_error'), { code: ev.error?.code || 'live_session_error' }));
        }
      };
      const onHandshakeError = (error) => done(error);
      const onHandshakeClose = (code) => { if (!this.upstreamReady) done(Object.assign(Error('live_closed_' + code), { code: 'live_closed' })); };
      const done = (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try { ws.off('message', onHandshake); } catch {}
        try { ws.off('error', onHandshakeError); } catch {}
        try { ws.off('close', onHandshakeClose); } catch {}
        error ? reject(error) : resolve();
      };
      ws.once('open', async () => {
        await Promise.race([
          this.profileContextPromise || Promise.resolve(''),
          new Promise((resolve) => { const t = setTimeout(resolve, 500); t.unref?.(); })
        ]).catch(() => '');
        if (settled || ws.readyState !== WS_OPEN) return;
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
      ws.on('message', onHandshake);
      ws.on('error', onHandshakeError);
      ws.on('close', onHandshakeClose);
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
    if (this.greetingTurnId) return true;
    if (this.playbackGuardUntil && now < this.playbackGuardUntil) return true;
    return !!(this.assistant && (this.assistant.audioStarted || this.assistant.text));
  }

  recordOutputRms(rms, at = this.now()) {
    const sample = Math.max(0, Number(rms) || 0);
    this.outputRmsWindow.push({ at, rms: sample });
    const cutoff = this.now() - 2500;
    while (this.outputRmsWindow.length > 96 || (this.outputRmsWindow.length && this.outputRmsWindow[0].at < cutoff)) {
      this.outputRmsWindow.shift();
    }
  }

  recentOutputPeakRms(now = this.now()) {
    const minAt = now - 1400;
    const maxAt = now - 220;
    let peak = 0;
    for (const item of this.outputRmsWindow) {
      if (item.at >= minAt && item.at <= maxAt && item.rms > peak) peak = item.rms;
    }
    return peak;
  }

  observeEchoCalibration(rms, now) {
    const sample = Math.min(Math.max(0, Number(rms) || 0), 0.95);
    if (sample <= 0) return;
    if (sample > this.turnEchoPeakRms) this.turnEchoPeakRms = sample;
    const outPeak = this.recentOutputPeakRms(now);
    const ambientFloor = this.noiseFloorRms || 0;
    if (outPeak >= 0.025 && sample >= 0.025 && sample >= ambientFloor * 1.4) {
      if (sample > this.sessionEchoPeakRms) this.sessionEchoPeakRms = sample;
      const ratio = Math.min(4.0, sample / outPeak);
      if (ratio > this.sessionEchoGain) {
        this.sessionEchoGain = this.sessionEchoGain
          ? Math.max(this.sessionEchoGain, this.sessionEchoGain * 0.5 + ratio * 0.5)
          : ratio;
      }
      if (!this.echoCalibratedLogged && (this.sessionEchoPeakRms >= 0.08 || this.sessionEchoGain >= 0.6)) {
        this.echoCalibratedLogged = true;
        this.logger(JSON.stringify({
          event: 'live_echo_profile', session: this.sessionId.slice(0, 12),
          echoPeak: Number(this.sessionEchoPeakRms.toFixed(3)),
          echoGain: Number(this.sessionEchoGain.toFixed(2)),
          speakerphone: true
        }));
      }
    }
  }

  updateGateBaseline(rms) {
    const sample = Math.min(Math.max(0, Number(rms) || 0), 0.95);
    if (sample > (this.gateEchoBaseline || 0)) this.gateEchoBaseline = sample;
    if (sample > (this.turnEchoPeakRms || 0)) this.turnEchoPeakRms = sample;
  }

  handleGatedAudio(chunk, rms, now) {
    if (this.greetingTurnId) {
      this.observeEchoCalibration(rms, now);
      const sinceStart = now - (this.greetingStartedAt || now);
      if (sinceStart < 520) return;
      const outPeak = this.recentOutputPeakRms(now);
      const measuredEcho = Math.max(this.turnEchoPeakRms || 0, this.sessionEchoPeakRms || 0);
      const speakerphone = measuredEcho >= 0.08 || (this.sessionEchoGain || 0) >= 0.6;
      const ambient = (this.noiseFloorRms || 0) * Number(this.config.session?.bargeNoiseMultiplier ?? 2.2);
      const absMin = Number(this.config.session?.bargeLoudRms ?? 0.16);
      const threshold = speakerphone ? Math.max(0.5, measuredEcho * 2.4, ambient) : Math.max(absMin * 1.15, measuredEcho * 2.2, ambient);
      const required = speakerphone ? 6 : 5;
      if (rms >= threshold) {
        this.gateLoudFrames++;
        this.bargeFrames.push(chunk);
        if (this.bargeFrames.length > 8) this.bargeFrames.shift();
        if (this.gateLoudFrames >= required) {
          this.triggerGreetingBarge(now, { rms, threshold, measuredEcho, outPeak, speakerphone });
        }
        return;
      }
      this.gateLoudFrames = 0;
      this.bargeFrames = [];
      return;
    }
    const speaking = !!(this.assistant && this.assistant.audioStarted);
    const lastOut = this.assistant ? (this.assistant.lastOutputAt || this.assistant.firstAudioAt || 0) : 0;
    const activelySpeaking = speaking && !this.toolPending;
    if (!activelySpeaking) {
      const guardActive = !this.toolPending && this.playbackGuardUntil && now < this.playbackGuardUntil;
      if (!guardActive) {
        if (!this.inputGateReleasedLogged) {
          this.inputGateReleasedLogged = true;
          this.logger(JSON.stringify({ event: 'live_input_gate_released', session: this.sessionId.slice(0, 12), hadAssistant: !!this.assistant, toolPending: this.toolPending, staleMs: lastOut ? now - lastOut : null }));
        }
        const sample = Math.min(rms, 0.35);
        this.micPeakWindow.push({ at: now, rms });
        while (this.micPeakWindow.length && now - this.micPeakWindow[0].at > 1600) this.micPeakWindow.shift();
        if (rms > 0) this.noiseFloorRms = this.noiseFloorRms ? Math.min(0.12, this.noiseFloorRms * 0.998 + sample * 0.002) : sample;
        if (this.upstreamReady) this.sendUpstream({ type: 'session.input_audio.append', audio: chunk.toString('base64') });
        return;
      }
      this.observeEchoCalibration(rms, now);
      return;
    }
    this.inputGateReleasedLogged = false;
    const calibrationMs = Number(this.config.session?.bargeCalibrationMs ?? 1400);
    const sinceStart = now - (this.gateStartedAt || now);
    if (sinceStart < calibrationMs) {
      this.updateGateBaseline(rms);
      this.observeEchoCalibration(rms, now);
      return;
    }
    const outPeak = this.recentOutputPeakRms(now);
    const measuredEcho = Math.max(this.turnEchoPeakRms || 0, this.gateEchoBaseline || 0, this.sessionEchoPeakRms || 0);
    const speakerphone = measuredEcho >= 0.08 || (this.sessionEchoGain || 0) >= 0.6;
    const predictedEcho = outPeak >= 0.015 ? outPeak * Math.max(1.0, this.sessionEchoGain || 0) : 0;
    const echoCeiling = Math.max(measuredEcho, predictedEcho);
    const absMin = Number(this.config.session?.bargeLoudRms ?? 0.16);
    const ambientThreshold = (this.noiseFloorRms || 0) * Number(this.config.session?.bargeNoiseMultiplier ?? 2.2);
    const threshold = speakerphone && outPeak >= 0.015
      ? Math.max(0.55, echoCeiling * 2.4, ambientThreshold)
      : Math.max(absMin, echoCeiling * 2.2, ambientThreshold);
    const requiredFrames = speakerphone && outPeak >= 0.015 ? 6 : 4;
    if (rms >= threshold) {
      this.gateLoudFrames++;
      this.bargeFrames.push(chunk);
      if (this.bargeFrames.length > 8) this.bargeFrames.shift();
      if (this.gateLoudFrames >= requiredFrames) {
        this.triggerLoudBarge(now, { rms, threshold, echoCeiling, outPeak, sinceStart, speakerphone });
      }
      return;
    }
    this.gateLoudFrames = 0;
    this.bargeFrames = [];
    this.updateGateBaseline(rms);
    this.observeEchoCalibration(rms, now);
  }

  triggerGreetingBarge(now, diag = {}) {
    const greetingTurnId = this.greetingTurnId;
    if (!greetingTurnId) return;
    const buffered = this.bargeFrames;
    this.bargeFrames = [];
    this.gateLoudFrames = 0;
    this.greetingTurnId = null;
    if (this.greetingTimer) { clearTimeout(this.greetingTimer); this.greetingTimer = null; }
    if (this.greetingSendTimer) { clearTimeout(this.greetingSendTimer); this.greetingSendTimer = null; }
    this.greetingPcm = null;
    this.greetingOffset = 0;
    this.playbackGuardUntil = 0;
    this.gateStartedAt = 0;
    this.gateEchoBaseline = 0;
    this.turnEchoPeakRms = 0;
    this.sendJson({ type: 'audio_clear', reason: 'greeting_barge' });
    this.sendJson({ type: 'interrupted', turnId: greetingTurnId, reason: 'greeting_barge' });
    this.setState('listening', '好，你说。');
    this.logger(JSON.stringify({
      event: 'live_greeting_barge', session: this.sessionId.slice(0, 12), frames: buffered.length,
      rms: diag.rms != null ? Number(diag.rms.toFixed(3)) : undefined,
      threshold: diag.threshold != null ? Number(diag.threshold.toFixed(3)) : undefined,
      speakerphone: diag.speakerphone === true
    }));
    if (this.upstreamReady && !diag.speakerphone) {
      for (const frame of buffered) {
        this.sendUpstream({ type: 'session.input_audio.append', audio: frame.toString('base64') });
      }
    }
  }

  triggerLoudBarge(now, diag = {}) {
    this.cancelPendingVisual();
    try { this.toolController?.abort(); } catch {}
    this.toolController = null;
    const assistant = this.assistant;
    if (!assistant) return;
    const buffered = this.bargeFrames;
    this.bargeFrames = [];
    this.gateLoudFrames = 0;
    this.gateEchoBaseline = 0;
    this.turnEchoPeakRms = 0;
    this.gateStartedAt = 0;
    this.interruptedAt = now;
    this.interruptedText = String(assistant.text || '');
    this.lastDiscardedVoicedAt = now;
    this.bargeUserSpoke = false;
    this.discardOutput = true;
    this.discardOutputUntil = now + 12000;
    this.playbackGuardUntil = now + 60;
    this.resetAssistantForBarge();
    this.sendJson({ type: 'audio_clear', reason: 'barge_in' });
    this.sendJson({ type: 'interrupted', turnId: assistant.turnId || null, reason: 'barge_in' });
    this.setState('listening', '好，你说。');
    this.logger(JSON.stringify({
      event: 'live_barge_loud', session: this.sessionId.slice(0, 12), frames: buffered.length,
      rms: diag.rms != null ? Number(diag.rms.toFixed(3)) : undefined,
      threshold: diag.threshold != null ? Number(diag.threshold.toFixed(3)) : undefined,
      echoCeiling: diag.echoCeiling != null ? Number(diag.echoCeiling.toFixed(3)) : undefined,
      outPeak: diag.outPeak != null ? Number(diag.outPeak.toFixed(3)) : undefined,
      sinceStartMs: diag.sinceStart != null ? Math.round(diag.sinceStart) : undefined,
      speakerphone: diag.speakerphone === true
    }));
    // Only forward buffered frames upstream when speakerphone echo is not active,
    // so speaker playback never gets re-injected as phantom user speech.
    if (this.upstreamReady && !diag.speakerphone) {
      for (const frame of buffered) {
        this.sendUpstream({ type: 'session.input_audio.append', audio: frame.toString('base64') });
      }
    }
  }

  onAudio(buffer) {
    if (this.closed) return;
    this.lastActivityAt = this.now();
    const chunk = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
    if (!chunk.length || chunk.length > 64 * 1024) return;
    const rms = pcmRms16(chunk);
    const now = this.now();
    if (this.callMode === 'listen') {
      if (!this.meeting.active || this.meeting.paused) return;
      if (this.upstreamReady) this.sendUpstream({ type: 'session.input_audio.append', audio: chunk.toString('base64') });
      return;
    }
    if (this.isInputGated()) {
      this.handleGatedAudio(chunk, rms, now);
      return;
    }
    if (rms > 0) {
      this.micPeakWindow.push({ at: now, rms });
      while (this.micPeakWindow.length && now - this.micPeakWindow[0].at > 1600) this.micPeakWindow.shift();
      this.noiseFloorRms = this.noiseFloorRms ? Math.min(0.12, this.noiseFloorRms * 0.998 + rms * 0.002) : rms;
    }
    if (this.upstreamReady) {
      this.sendUpstream({ type: 'session.input_audio.append', audio: chunk.toString('base64') });
    }
  }

  onResumed() {
    const now = this.now();
    const hadActiveOutput = !!(this.assistant || this.greetingTurnId || this.toolPending);
    if (this.greetingTimer) { clearTimeout(this.greetingTimer); this.greetingTimer = null; }
    if (this.greetingSendTimer) { clearTimeout(this.greetingSendTimer); this.greetingSendTimer = null; }
    this.greetingPcm = null;
    this.greetingOffset = 0;
    this.greetingTurnId = null;
    this.cancelPendingVisual();
    this.cancelOutputEnd();
    this.resetAssistantForBarge();
    this.playbackGuardUntil = 0;
    this.gateStartedAt = 0;
    this.gateEchoBaseline = 0;
    this.turnEchoPeakRms = 0;
    this.gateLoudFrames = 0;
    this.bargeFrames = [];
    this.interruptedAt = 0;
    this.interruptedText = '';
    this.lastDiscardedVoicedAt = 0;
    this.bargeUserSpoke = false;
    this.discardOutput = hadActiveOutput;
    this.discardOutputUntil = hadActiveOutput ? now + 1200 : 0;
    this.sendJson({ type: 'audio_clear', reason: 'resumed' });
    this.sendJson({ type: 'resumed', sessionId: this.sessionId });
    this.setState('listening', '连接已恢复，继续说。');
  }

  onClientMessage(raw) {
    if (this.closed) return;
    this.lastActivityAt = this.now();
    const message = parseJson(Buffer.isBuffer(raw) ? raw.toString('utf8') : String(raw));
    if (!message || typeof message !== 'object') return;
    const type = message.type;
    if (type === 'start') {
      if (message.mode === 'listen') this.setMeetingMode('listen', { fresh: true });
      if (this.callMode !== 'listen' && message.greet !== false && !this.greeted && this.config.session?.greeting !== false) {
        this.greeted = true;
        if (!this.playStaticGreeting()) this.sendGreetingTrigger();
      }
      return;
    }
    if (type === 'mode_set') {
      this.setMeetingMode(message.mode === 'listen' ? 'listen' : 'chat', { fresh: message.fresh === true });
      return;
    }
    if (type === 'listen_control') {
      this.handleListenControl(String(message.action || ''));
      return;
    }
    if (type === 'interrupt') {
      const now = this.now();
      this.cancelPendingVisual();
      try { this.toolController?.abort(); } catch {}
      this.toolController = null;
      const turnId = this.assistant?.turnId || null;
      this.interruptedText = String(this.assistant?.text || '');
      this.resetAssistantForBarge();
      const hadGreeting = !!this.greetingTurnId;
      if (this.greetingTurnId) {
        this.greetingTurnId = null;
        if (this.greetingTimer) { clearTimeout(this.greetingTimer); this.greetingTimer = null; }
        if (this.greetingSendTimer) { clearTimeout(this.greetingSendTimer); this.greetingSendTimer = null; }
        this.greetingPcm = null;
        this.greetingOffset = 0;
      }
      this.interruptedAt = now;
      this.lastDiscardedVoicedAt = now;
      this.bargeUserSpoke = false;
      this.discardOutput = !!turnId && !hadGreeting;
      this.discardOutputUntil = this.discardOutput ? now + 12000 : 0;
      this.playbackGuardUntil = 0;
      this.sendJson({ type: 'audio_clear', reason: 'client_interrupt' });
      this.sendJson({ type: 'interrupted', turnId, reason: 'client_interrupt' });
      this.setState('listening', '好，你说。');
      return;
    }
    if (type === 'playback_ended') {
      const now = this.now();
      const tailGuardMs = Math.min(180, Number(this.config.session?.playbackTailGuardMs ?? 80));
      this.playbackGuardUntil = Math.min(this.playbackGuardUntil || Infinity, now + tailGuardMs);
      this.gateEchoBaseline = 0;
      this.turnEchoPeakRms = 0;
      this.gateLoudFrames = 0;
      this.bargeFrames = [];
      if (this.greetingTurnId) {
        this.greetingTurnId = null;
        if (this.greetingTimer) { clearTimeout(this.greetingTimer); this.greetingTimer = null; }
        if (this.greetingSendTimer) { clearTimeout(this.greetingSendTimer); this.greetingSendTimer = null; }
        this.greetingPcm = null;
        this.greetingOffset = 0;
        this.setState('listening', '我在听，继续说。');
      }
      return;
    }
    if (type === 'visual_back') { this.restoreVisualParent(); return; }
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
    this.greetingStartedAt = now;
    this.greetingPcm = pcm;
    this.greetingOffset = 0;
    this.gateLoudFrames = 0;
    this.bargeFrames = [];
    this.playbackGuardUntil = now + durationMs + 1400;
    this.sendJson(withConceptMetadata({ type: 'assistant_text', turnId, text, final: true, lang: 'zh' }));
    this.sendJson({ type: 'audio_start', turnId, sampleRate: 24000 });
    this.setState('speaking');
    const tick = () => {
      if (this.closed || this.greetingTurnId !== turnId || !this.greetingPcm) return;
      const offset = this.greetingOffset;
      if (offset >= this.greetingPcm.length) {
        this.greetingSendTimer = null;
        this.sendJson({ type: 'audio_end', turnId });
        return;
      }
      const slice = this.greetingPcm.subarray(offset, Math.min(offset + 3840, this.greetingPcm.length));
      this.greetingOffset += slice.length;
      const sentAt = this.now();
      this.recordOutputRms(pcmRms16(slice), sentAt);
      this.sendBinary(slice);
      this.greetingSendTimer = setTimeout(tick, 80);
      this.greetingSendTimer.unref?.();
    };
    tick();
    if (this.greetingTimer) clearTimeout(this.greetingTimer);
    this.greetingTimer = setTimeout(() => {
      this.greetingTimer = null;
      if (this.closed || this.greetingTurnId !== turnId) return;
      this.greetingTurnId = null;
      this.greetingPcm = null;
      this.greetingOffset = 0;
      if (this.greetingSendTimer) { clearTimeout(this.greetingSendTimer); this.greetingSendTimer = null; }
      this.setState('listening', '我在听，继续说。');
      this.playbackGuardUntil = this.now() + 80;
    }, durationMs + 900);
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
    const now = this.now();
    this.lastActivityAt = now;
    if (now < this.suppressUserUntil) return;
    if (this.callMode === 'listen' && this.meeting?.active && !this.meeting.paused) {
      if (!this.meeting.firstSpeechAt) this.meeting.firstSpeechAt = now;
      if (!this.currentVisual && !this.meeting.stubSent && String(this.user.text + delta).trim().length >= 2) {
        this.meeting.stubSent = true;
        this.sendTopicStub(String(this.user.text + delta).trim());
      }
    }
    this.user.text += delta;
    if (this.callMode !== 'listen' && !this.currentVisual && !this.user.stubSent && this.user.text.trim().length >= 2) {
      this.user.stubSent = true;
      this.sendTopicStub(this.user.text);
    }
    if (this.user.text.length > 1500) this.user.text = this.user.text.slice(-1500);
    if (this.discardOutput && !this.bargeUserSpoke) {
      const candidate = sanitizeForSpeech(this.user.text);
      if (candidate.length >= 2 && now >= (this.interruptedAt || 0) + 450
          && (!this.interruptedText || echoLikelihood(candidate, this.interruptedText) < 0.5)) {
        this.bargeUserSpoke = true;
      }
    }
    if (this.user.timer) clearTimeout(this.user.timer);
    this.sendJson({ type: 'user_transcript_partial', text: this.user.text.slice(0, 400) });
    this.user.timer = setTimeout(() => this.finalizeUser(), 650);
    this.user.timer.unref?.();
  }

  finalizeUser() {
    if (this.user.timer) { clearTimeout(this.user.timer); this.user.timer = null; }
    const text = sanitizeForSpeech(this.user.text);
    const hadStub = !!this.user.stubSent;
    this.user.text = '';
    this.user.stubSent = false;
    if (!text) return;
    const now = this.now();
    if (this.callMode === 'listen') {
      if (!this.meeting.active || this.meeting.paused) {
        this.sendJson({ type: 'user_transcript', text, final: true, ignored: 'listen_inactive' });
        return;
      }
      const seq = this.meeting.segments.length + 1;
      const at = now;
      if (!this.meeting.firstSpeechAt) this.meeting.firstSpeechAt = at;
      this.meeting.segments.push({ seq, at, text });
      if (!this.currentVisual && !this.meeting.stubSent) { this.meeting.stubSent = true; this.sendTopicStub(text); }
      this.lastActivityAt = at;
      this.sendJson({ type: 'user_transcript', text, final: true });
      this.sendJson({ type: 'meeting_segment', seq, at, text, final: true });
      this.logger(JSON.stringify({ event: 'meeting_segment', session: this.sessionId.slice(0, 12), seq, chars: text.length }));
      return;
    }
    if (this.discardOutput && text.length >= 2 && now >= (this.interruptedAt || 0) + 450
        && (!this.interruptedText || echoLikelihood(text, this.interruptedText) < 0.5)) {
      this.discardOutput = false;
      this.discardOutputUntil = 0;
      this.bargeUserSpoke = false;
    }
    this.turnCount++;
    this.history.push({ role: 'user', content: text });
    if (this.history.length > 40) this.history.shift();
    this.transcript.push({ role: 'user', content: text });
    if (this.transcript.length > 200) this.transcript.shift();
    this.sendJson({ type: 'user_transcript', text, final: true });
    this.logger(JSON.stringify({ event: 'live_user_final', session: this.sessionId.slice(0, 12), chars: text.length, turn: this.turnCount }));
    this.toolUsedThisTurn = false;
    if (isExplicitClearVisualRequest(text)) {
      this.cancelPendingVisual();
      this.currentVisual = null;
      this.currentVisualPayload = null;
      this.visualStack = [];
      this.sendVisualPayload(shortId('vis'), { kind: 'none', explicit: true, clear: true, source: 'model' });
      return;
    }
    if (this.currentVisual && isVisualBackRequest(text)) {
      this.restoreVisualParent();
      return;
    }
    if (this.currentVisual && isVisualTopicSwitch(text, this.currentVisual)) {
      this.cancelPendingVisual();
      this.currentVisual = null;
      this.currentVisualPayload = null;
      this.visualStack = [];
      this.sendTopicStub(text);
      this.logger(JSON.stringify({ event: 'live_visual_topic_switch_stub', session: this.sessionId.slice(0, 12) }));
      return;
    }
    // Never leave the canvas blank while the conversation starts: paint a rough topic sketch from the user's words;
    // the full planner replaces it as soon as the grounded diagram is ready.
    if (!this.currentVisual && !hadStub) this.sendTopicStub(text);
  }

  onAssistantDelta(delta) {
    if (!delta || this.callMode === 'listen') return;
    if (this.greetingTurnId) return;
    if (this.discardOutput) {
      if (this.now() <= this.discardOutputUntil) return;
      this.discardOutput = false;
      this.discardOutputUntil = 0;
    }
    this.finalizeUser();
    if (!this.assistant) this.assistant = {
      turnId: shortId('turn'), text: '', audioStarted: false, startedAt: this.now(),
      lastOutputAt: this.now(), firstAudioAt: null, audioBytes: 0, midVisualTriggered: false,
      firstDeltaAt: this.now(), streamVisualStarted: false,
      streamVisualAttempts: 0, lastVisualAttemptChars: 0, nextVisualRetryAt: 0, streamVisualSucceeded: false
    };
    this.assistant.text += delta;
    this.assistant.lastOutputAt = this.now();
    if (!this.assistant.firstDeltaAt) this.assistant.firstDeltaAt = this.now();
    this.maybeStartStreamVisual();
    if (!this.frontRefusalLogged) {
      const refusal = detectRedirectOrRefusal(this.assistant.text);
      if (refusal) {
        this.frontRefusalLogged = true;
        this.logger(JSON.stringify({ event: 'live_front_refusal_detected', session: this.sessionId.slice(0, 12), token: refusal }));
      }
    }
    this.flushPendingVisualIfReady();
    // Diagrams are planned only from the completed assistant answer (no intermediate partial content).
    const now = this.now();
    if (now - this.lastPartialSentAt >= 80) {
      this.lastPartialSentAt = now;
      this.sendJson({ type: 'assistant_text', turnId: this.assistant.turnId, text: this.assistant.text.slice(0, 1200), final: false, lang: 'zh' });
    }
    this.scheduleOutputEnd(this.assistant.audioStarted ? 1050 : 850);
  }

  onOutputAudio(delta) {
    if (!delta || this.callMode === 'listen') return;
    if (this.greetingTurnId) return;
    let pcm;
    try { pcm = Buffer.from(delta, 'base64'); } catch { return; }
    if (!pcm.length) return;
    const now = this.now();
    const chunkRms = pcmRms16(pcm);
    const voiced = chunkRms >= OUTPUT_VOICE_RMS;
    if (this.discardOutput) {
      if (voiced) {
        this.lastDiscardedVoicedAt = now;
        if (now <= this.discardOutputUntil) return;
      } else {
        const minHoldDone = this.bargeUserSpoke || now >= (this.interruptedAt || 0) + 1500;
        const quietGap = this.bargeUserSpoke ? 250 : 1000;
        if (minHoldDone && now - (this.lastDiscardedVoicedAt || 0) >= quietGap) {
          this.discardOutput = false;
          this.discardOutputUntil = 0;
          this.bargeUserSpoke = false;
        }
        return;
      }
      this.discardOutput = false;
      this.discardOutputUntil = 0;
    }
    if (!this.assistant?.audioStarted) {
      if (!voiced) return;
      this.finalizeUser();
      if (!this.assistant) this.assistant = {
        turnId: shortId('turn'), text: '', audioStarted: false, startedAt: now,
        lastOutputAt: now, firstAudioAt: null, audioBytes: 0,
        streamVisualStarted: false, streamVisualAttempts: 0, lastVisualAttemptChars: 0, nextVisualRetryAt: 0, streamVisualSucceeded: false
      };
      this.assistant.audioStarted = true;
      this.assistant.firstAudioAt = now;
      this.assistant.lastOutputAt = now;
      if (!Number.isFinite(this.assistant.audioBytes)) this.assistant.audioBytes = 0;
      this.gateStartedAt = now;
      this.gateEchoBaseline = 0;
      this.turnEchoPeakRms = 0;
      this.gateLoudFrames = 0;
      this.bargeFrames = [];
      this.sendJson({ type: 'audio_start', turnId: this.assistant.turnId, sampleRate: 24000 });
      this.setState('speaking');
      this.logger(JSON.stringify({
        event: 'live_first_audio', session: this.sessionId.slice(0, 12),
        ms: this.assistant.firstAudioAt - this.assistant.startedAt
      }));
    }
    this.flushPendingVisualIfReady();
    // Forward every chunk after audio_start to preserve timing and avoid splicing words.
    this.recordOutputRms(chunkRms, now);
    this.assistant.audioBytes += pcm.length;
    this.sendBinary(pcm);
    if (voiced) {
      this.assistant.lastOutputAt = now;
      this.scheduleOutputEnd(1050);
    }
  }

  resetAssistantForBarge() {
    this.gateLoudFrames = 0;
    this.bargeFrames = [];
    this.gateEchoBaseline = 0;
    this.turnEchoPeakRms = 0;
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
      this.transcript.push({ role: 'assistant', content: text });
      if (this.transcript.length > 200) this.transcript.shift();
      this.sendJson(withConceptMetadata({
        type: 'assistant_text', turnId: assistant.turnId, text, final: true, lang: 'zh'
      }));
      this.requestVisual(assistant.turnId, text).catch(() => {});
      this.requestTaskCard(assistant.turnId, text).catch(() => {});
    }
    if (assistant.audioStarted) {
      const now = this.now();
      const estimatedEnd = (assistant.firstAudioAt || assistant.startedAt || now) + (assistant.audioBytes || 0) / BYTES_PER_MS_24K + 350;
      this.playbackGuardUntil = Math.max(now, estimatedEnd) + Math.max(900, Number(this.config.session?.echoGuardMs ?? 700));
      this.gateEchoBaseline = 0;
      this.turnEchoPeakRms = 0;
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
    if (!item || item.type !== 'function_call' || this.callMode === 'listen') return;
    if (this.discardOutput && !this.bargeUserSpoke && this.now() <= this.discardOutputUntil) return;
    const name = String(item.name || '');
    const callId = String(item.call_id || '');
    if (!callId || this.seenToolCalls.has(callId)) return;
    this.seenToolCalls.add(callId);
    if (this.seenToolCalls.size > 128) this.seenToolCalls.delete(this.seenToolCalls.values().next().value);
    const args = parseJson(item.arguments || '{}') || {};
    this.toolPending++;
    this.cancelPendingVisual();
    if (this.assistant) {
      this.assistant.streamVisualStarted = false;
      this.assistant.streamVisualAttempts = 0;
      this.assistant.lastVisualAttemptChars = 0;
      this.assistant.nextVisualRetryAt = 0;
      this.assistant.streamVisualSucceeded = false;
    }
    this.cancelOutputEnd();
    this.setState('thinking', '我查一下，稍等。');
    const started = this.now();
    this.toolUsedThisTurn = true;
    this.logger(JSON.stringify({ event: 'live_tool_call', session: this.sessionId.slice(0, 12), tool: name }));
    let output;
    if (name === 'ask_aipro') {
      output = await this.answerWithAipro(String(args.question || '').slice(0, 1000));
    } else {
      output = '这个工具当前不可用。';
    }
    if (this.closed) return;
    if (!output) {
      this.toolPending = Math.max(0, this.toolPending - 1);
      if (this.toolPending === 0 && this.assistant) this.scheduleOutputEnd(1200);
      return;
    }
    this.logger(JSON.stringify({ event: 'live_tool_result', session: this.sessionId.slice(0, 12), ms: this.now() - started, chars: output.length }));
    this.sendUpstream({
      type: 'session.item.create', event_id: shortId('evt_tool'),
      item: { type: 'function_call_output', call_id: callId, output: String(output).slice(0, 4000) }
    });
    this.toolPending = Math.max(0, this.toolPending - 1);
    if (this.toolPending === 0) {
      const lastUser = [...this.history].reverse().find(item => item.role === 'user');
      const q = String(lastUser?.content || '').trim();
      if (q && output && output !== '这个工具当前不可用。') {
        this.logger(JSON.stringify({ event: 'live_visual_tool_start', session: this.sessionId.slice(0, 12), turn: String(this.assistant?.turnId || '').slice(0, 12), chars: String(output).length }));
        this.startPendingVisual(q, output, this.assistant?.text || '', { explicitDraw: isExplicitDrawRequest(q) });
        if (this.assistant) {
          this.assistant.streamVisualStarted = true;
          this.assistant.streamVisualAttempts = Math.max(1, this.assistant.streamVisualAttempts || 0);
          this.assistant.lastVisualAttemptChars = String(this.assistant.text || '').length;
        }
      }
      if (this.assistant) this.scheduleOutputEnd(4500);
      else this.setState('thinking', '马上告诉你。');
    }
  }

  async handleDelegation(ev) {
    if (this.callMode === 'listen' || this.closed) return;
    const delegationId = ev?.delegation_id;
    const eventKey = ev?.event_id || '';
    const summary = String(ev?.summary || ev?.context?.summary || '').slice(0, 1000);
    if (!delegationId || !summary) return;
    if (this.discardOutput && !this.bargeUserSpoke && this.now() <= this.discardOutputUntil) return;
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
    if (this.closed) return;
    if (!output) {
      this.toolPending = Math.max(0, this.toolPending - 1);
      if (this.toolPending === 0 && this.assistant) this.scheduleOutputEnd(1200);
      return;
    }
    this.logger(JSON.stringify({ event: 'live_delegation_result', session: this.sessionId.slice(0, 12), ms: this.now() - started, chars: output.length }));
    this.sendUpstream({
      type: 'session.commentary.append', event_id: shortId('evt_comment'), delegation_id: delegationId,
      content: String(output).slice(0, 4000)
    });
    this.toolPending = Math.max(0, this.toolPending - 1);
    if (this.toolPending === 0 && this.assistant) this.scheduleOutputEnd(4500);
  }

  async answerWithAipro(question) {
    if (!question?.trim()) return '请再说一下要查询什么。';
    if (!this.config.qcaBrain?.answer) return '查询服务暂时不可用，请稍后再试。';
    await Promise.race([
      this.profileContextPromise || Promise.resolve(''),
      new Promise((resolve) => { const t = setTimeout(resolve, 500); t.unref?.(); })
    ]);
    const hasCapability = !!this.aiproContext?.environmentVariables?.AIPRO_CAPABILITY;
    const verifiedName = String(this.profile?.name || '').trim()
      || (/\[已验证本人\]\s*姓名：([^。\n]+)/.exec(this.profileContext || '')?.[1] || '').trim();
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(this.now()));
    const message = [
      '[语音前台工具请求] 请以同一个“小詹”数字员工身份回答来电人的问题，使用完整人设、挂载技能、知识库和业务规则，不要降级成普通语音助手。',
      '重要：来电人已经在本语音通话里找到你本人，请直接在本通话中回答；绝对不要引导对方去微信、其他渠道或重新找人。',
      VOICE_VISUAL_DIRECTIVE,
      '禁止输出这些话或其改写：画不了图、无法画图、不能画图、生成不了图、去微信看、在微信里找小詹、联系本人、打开微信。用户要图时，用口语给出清晰结构即可，本通话前端会自动出图。',
      verifiedName ? `来电人已通过 学习中心姓名+手机号验证，本人是：${verifiedName}。可以自然称呼对方。` : '本次来电人尚未通过姓名+手机号验证。',
      '知识/课程/流程管理/AI 产品/专业方法问题：直接基于你的人设、技能和已挂载知识库回答；需要时读取允许的技能文档，不要为了普通知识问题强行运行 shell。',
      hasCapability
        ? '涉及本人报名/学习档案/课程/笔记，或管理员只读统计等真实数据：优先使用 /data/bin/aipro 只读命令（先 /data/bin/aipro doctor --json；本人报名 /data/bin/aipro enrollments mine --json；本人档案 /data/bin/aipro member identity --json；课程/笔记按支持命令只读查询）。命令单独执行，不拼接 shell、管道或重定向。'
        : '当前没有可用的个人只读查询凭证：直接回答公开知识/课程/人设内容；涉及个人数据时如实说明这项暂时查不了，请留在本通话继续问能回答的部分，不要引导去微信，不编造。',
      '不得查询他人隐私、不得写入/删除/修改/发送/创建任务/改配置；工具失败或权限不足如实说明，不编造数字。',
      '请直接给出口语化结果，控制在120字以内、最多3句话，像打电话一样自然，不要Markdown、列表、链接或表情；只有用户明确要求详细时才展开。',
      `当前北京时间：${date}。`,
      this.buildMaterialContext(question, 3000),
      `用户问题：${question}`
    ].filter(Boolean).join('\n');
    try { this.toolController?.abort(); } catch {}
    const controller = new AbortController();
    this.toolController = controller;
    const run = async (useSession, extra = '') => this.config.qcaBrain.answer({
      message: extra ? `${message}\n${extra}` : message,
      signal: controller.signal,
      context: {
        persona: sanitizePersonaForVoice(this.config.persona || ''),
        rules: buildVoiceVisualRules(this.config.voiceRules || ''),
        profile: this.profileContext || '',
        thread: this.history.slice(-12).map((item) => (item.role === 'user' ? '用户：' : '小詹：') + item.content).join('\n')
      },
      policyDigest: this.config.policyDigest,
      simple: false,
      keepSession: true,
      ...(useSession && this.toolQcaSessionId ? { sessionId: this.toolQcaSessionId, lastEventId: this.toolQcaLastEventId } : {}),
      ...(hasCapability ? { environmentVariables: this.aiproContext.environmentVariables } : {}),
      ...(this.aiproContext?.principal ? { toolParameterContext: this.aiproContext.principal } : {})
    });
    try {
      let result;
      try {
        result = await run(true);
      } catch (error) {
        if (error?.code === 'qoder_session_recreate_needed' && this.toolQcaSessionId) {
          this.toolQcaSessionId = '';
          this.toolQcaLastEventId = '';
          result = await run(false);
        } else {
          throw error;
        }
      }
      if (result?.sessionId) this.toolQcaSessionId = result.sessionId;
      if (result?.lastEventId) this.toolQcaLastEventId = result.lastEventId;
      if (this.closed || controller.signal.aborted) return '';
      let text = String(result?.text || '').trim() || '没有查到明确结果。';
      const bad = detectRedirectOrRefusal(text);
      if (bad) {
        this.logger(JSON.stringify({ event: 'live_answer_guarded', session: this.sessionId.slice(0, 12), token: bad }));
        const retry = await run(true, '上一次回答出现了禁止的推脱或换渠道表达，这是错误回答。请立刻重写：留在本通电话直接回答，系统会自动出图；不要出现微信、小詹微信、联系本人、画不了图、无法画图等字样。').catch(() => null);
        if (retry?.sessionId) this.toolQcaSessionId = retry.sessionId;
        if (retry?.lastEventId) this.toolQcaLastEventId = retry.lastEventId;
        const retryText = String(retry?.text || '').trim();
        if (retryText && !detectRedirectOrRefusal(retryText)) text = retryText;
        else text = '我直接在这儿给你讲清楚，屏幕上的全息面板会同步把结构画出来。';
      }
      return text;
    } catch (error) {
      this.logger(JSON.stringify({ event: 'live_tool_query_failed', session: this.sessionId.slice(0, 12), code: String(error?.code || error?.message || 'error').slice(0, 60) }));
      return '查询没有完成，目前无法确认结果。';
    }
  }

  buildVisualThread() {
    return this.history.slice(-6).map((item) => (item.role === 'user' ? '用户：' : '小詹：') + item.content).join('\n');
  }

  cancelPendingVisual() {
    this.visualEpoch++;
    try { this.pendingVisualController?.abort(); } catch {}
    this.pendingVisualController = null;
    this.pendingVisualLatest = null;
    this.pendingVisualTurn = '';
    this.pendingVisualPhase = '';
    this.pendingVisualInFlight = false;
    this.pendingVisualPromise = null;
    this.pendingVisualQuestion = '';
  }

  visualSummary(visual) {
    return {
      template: visual.template || '',
      kind: visual.kind,
      kindLabel: visual.kindLabel || '',
      title: visual.title || '',
      items: Array.isArray(visual.slots?.items) ? visual.slots.items.slice(0, 9).map(item => ({ label: item.label, detail: item.detail || item.sub || '', metric: item.metric || '', role: item.role, stage: item.stage, kind: item.kind })) : [],
      roles: Array.isArray(visual.slots?.roles) ? visual.slots.roles.slice(0, 6).map(role => ({ id: role.id, label: role.label, type: role.type })) : [],
      phases: Array.isArray(visual.slots?.phases) ? visual.slots.phases.slice(0, 4).map(phase => ({ id: phase.id, label: phase.label })) : [],
      people: Array.isArray(visual.slots?.blocks?.people) ? visual.slots.blocks.people.slice(0, 10).map(person => ({ id: person.id, name: person.name || '', role: person.role || '', tag: person.tag || '', avatar: person.avatar || 'neutral', maturity: person.maturity || '待评估', contact: person.contact || '首次接触' })) : [],
      path: Array.isArray(visual.path) ? visual.path.slice(0, 4) : [],
      rootTitle: visual.rootTitle || visual.title || '',
      focus: visual.focus || null,
      action: visual.action || ''
    };
  }

  restoreVisualParent() {
    if (this.closed || !this.visualStack.length) return false;
    this.cancelPendingVisual();
    const parent = this.visualStack.pop();
    this.currentVisual = parent.summary;
    this.currentVisualPayload = parent.payload;
    const restored = Object.assign({}, parent.payload, { restore: true });
    this.pendingVisualTurn = '';
    this.sendJson({ type: 'visual_payload', turnId: shortId('vis'), visual: restored });
    this.logger(JSON.stringify({ event: 'visual_restored_parent', session: this.sessionId.slice(0, 12), template: restored.template || '' }));
    return true;
  }

  sendVisualPayload(turnId, visual) {
    if (this.closed || !visual) return;
    if (visual.kind === 'none' && !visual.clear) {
      // keep / no-op: never wipe an already-displayed diagram on continuation turns.
      return;
    }
    if (visual.kind === 'none' && visual.clear) {
      this.currentVisual = null;
      this.currentVisualPayload = null;
      this.visualStack = [];
    } else if (visual.kind && visual.kind !== 'none') {
      const drilldown = visual.action === 'drilldown' || visual.focus?.mode === 'drilldown';
      const newRoot = visual.action === 'new_topic' || !this.currentVisual || !this.currentVisualPayload;
      if (drilldown && this.currentVisual && this.currentVisualPayload) {
        this.visualStack.push({ summary: this.currentVisual, payload: this.currentVisualPayload });
        if (this.visualStack.length > 5) this.visualStack.shift();
      } else if (newRoot) {
        this.visualStack = [];
      }
      this.currentVisual = this.visualSummary(visual);
      this.currentVisualPayload = visual;
    }
    this.pendingVisualTurn = turnId || '';
    this.sendJson({ type: 'visual_payload', turnId, visual });
    this.logger(JSON.stringify({ event: 'visual_payload_sent', session: this.sessionId.slice(0, 12), turn: String(turnId || '').slice(0, 12), kind: visual.kind, template: visual.template || undefined, action: visual.action || '', path: Array.isArray(visual.path) ? visual.path.length : 0 }));
  }

  flushPendingVisualIfReady() {
    if (this.closed || !this.pendingVisualLatest || !this.assistant?.turnId) return;
    const targetTurn = this.assistant.turnId;
    if (this.pendingVisualTurn && this.pendingVisualTurn === this.assistant.turnId) return;
    const visual = this.pendingVisualLatest;
    this.pendingVisualLatest = null;
    this.sendVisualPayload(targetTurn, visual);
  }

  maybeStartStreamVisual() {
    const assistant = this.assistant;
    if (!assistant || assistant.streamVisualSucceeded || this.closed || this.pendingVisualInFlight || this.pendingVisualPromise) return;
    if (this.toolPending > 0) return;
    const attempts = assistant.streamVisualAttempts || 0;
    if (attempts >= 3) return;
    if (this.now() < (assistant.nextVisualRetryAt || 0)) return;
    const lastUser = [...this.history].reverse().find(item => item.role === 'user');
    const q = String(lastUser?.content || '').trim();
    const a = String(assistant.text || '').trim();
    if (!q || !a) return;
    if (attempts > 0 && a.length <= (assistant.lastVisualAttemptChars || 0) + 4) return;
    const sinceDelta = this.now() - (assistant.firstDeltaAt || assistant.startedAt || this.now());
    const explicitDraw = isExplicitDrawRequest(q);
    if (!explicitDraw && /^(?:(?:好的|好|嗯+|行|可以|明白|收到|我知道了|稍等|请稍等|我查一下|我看一下|我帮你查(一下)?|我看看|马上)[，,。.!！~\s]*)+$/.test(a)) return;
    const ready = (explicitDraw && a.length >= 2) || a.length >= 18 || (/[。！？!?]/.test(a) && a.length >= 8) || (sinceDelta >= 700 && a.length >= 6);
    if (!ready) return;
    assistant.streamVisualAttempts = attempts + 1;
    assistant.lastVisualAttemptChars = a.length;
    assistant.streamVisualStarted = true;
    this.logger(JSON.stringify({ event: 'live_visual_stream_start', session: this.sessionId.slice(0, 12), turn: String(assistant.turnId || '').slice(0, 12), chars: a.length, elapsedMs: sinceDelta, attempt: attempts + 1 }));
    this.startPendingVisual(q, '', a, { explicitDraw });
  }

  scheduleVisualRetry(originAssistant, reason) {
    if (!originAssistant || this.assistant !== originAssistant || this.closed) return;
    if (originAssistant.streamVisualSucceeded) return;
    originAssistant.nextVisualRetryAt = this.now() + 600;
    originAssistant.streamVisualStarted = false;
    this.logger(JSON.stringify({ event: 'live_visual_stream_retry', session: this.sessionId.slice(0, 12), turn: String(originAssistant.turnId || '').slice(0, 12), attempt: originAssistant.streamVisualAttempts || 0, reason }));
  }

  startPendingVisual(question, knowledge, answer = '', { explicitDraw = false } = {}) {
    if (typeof this.config.planVisual !== 'function' || this.closed) return;
    const q = String(question || '').trim();
    const k = String(knowledge || '').trim();
    const a = String(answer || '').trim();
    const isDraw = explicitDraw || isExplicitDrawRequest(q);
    if (!isDraw && !k && !a && q.length < 8) return;
    this.cancelPendingVisual();
    const epoch = ++this.visualEpoch;
    const controller = new AbortController();
    this.pendingVisualController = controller;
    this.pendingVisualQuestion = q;
    this.pendingVisualLatest = null;
    this.pendingVisualTurn = '';
    const phase = k ? 'parallel' : (a ? 'stream' : 'draft');
    this.pendingVisualPhase = phase;
    this.pendingVisualInFlight = true;
    const thread = this.buildVisualThread();
    const currentVisual = this.currentVisual;
    const originAssistant = this.assistant;
    let keptVisual = false;
    const promise = Promise.resolve()
      .then(() => this.config.planVisual({
        question: q, knowledge: k, answer: a, thread, currentVisual,
        phase, explicitDraw: isDraw, signal: controller.signal
      }))
      .then((visual) => {
        if (epoch !== this.visualEpoch || controller.signal.aborted || this.closed) return null;
        if (!visual || (visual.kind === 'none' && !visual.clear)) {
          this.scheduleVisualRetry(originAssistant, 'empty');
          return null;
        }
        keptVisual = true;
        if (originAssistant && this.assistant === originAssistant) originAssistant.streamVisualSucceeded = true;
        this.pendingVisualLatest = visual;
        // Flush immediately so diagrams render live during thinking or speaking!
        this.flushPendingVisualIfReady();
        return visual;
      })
      .catch(() => {
        this.scheduleVisualRetry(originAssistant, 'error');
        return null;
      })
      .finally(() => {
        if (this.pendingVisualController === controller) this.pendingVisualController = null;
        if (epoch === this.visualEpoch) this.pendingVisualInFlight = false;
        if (!keptVisual && this.pendingVisualPromise === promise) this.pendingVisualPromise = null;
      });
    this.pendingVisualPromise = promise;
  }

  async requestTaskCard(turnId, text) {
    if (typeof this.config.planTaskCard !== 'function' || this.closed || !text) return;
    const lastUser = [...this.history].reverse().find(item => item.role === 'user');
    const q = lastUser?.content || '';
    try {
      const card = await this.config.planTaskCard({ question: q, answer: text, toolUsed: this.toolUsedThisTurn });
      if (card && !this.closed) {
        this.sendJson({ type: 'task_card', turnId: turnId || '', card });
        this.logger(JSON.stringify({ event: 'task_card_sent', session: this.sessionId.slice(0, 12), type: card.type, status: card.status }));
      }
    } catch {}
  }

  async requestVisual(turnId, text) {
    if (typeof this.config.planVisual !== 'function' || this.closed || !text) return;
    const epoch = this.visualEpoch;
    try {
      let visual = null;
      const pending = this.pendingVisualPromise;
      const pendingQuestion = this.pendingVisualQuestion;
      const pendingPhase = this.pendingVisualPhase;
      const pendingController = this.pendingVisualController;
      this.pendingVisualPromise = null;
      this.pendingVisualQuestion = '';
      this.pendingVisualPhase = '';
      if (pending) visual = await pending;
      if (this.pendingVisualController === pendingController) this.pendingVisualController = null;
      if (epoch !== this.visualEpoch) return;
      const lastUser = [...this.history].reverse().find(item => item.role === 'user');
      const q = lastUser?.content || pendingQuestion || '';
      const isDraw = isExplicitDrawRequest(q);
      // Refine with final answer whenever we didn't get a diagram yet OR the earlier visual was only a pre-answer draft and the final answer has rich substance.
      const shouldRefine = (!visual && !this.pendingVisualLatest) || pendingPhase === 'draft';
      if (shouldRefine) {
        const controller = new AbortController();
        this.pendingVisualController = controller;
        const refined = await this.config.planVisual({
          question: q, answer: text, thread: this.buildVisualThread(),
          currentVisual: this.currentVisual, turnId, phase: 'final',
          explicitDraw: isDraw, signal: controller.signal
        });
        if (this.pendingVisualController === controller) this.pendingVisualController = null;
        if (refined && (refined.kind !== 'none' || refined.clear || !this.currentVisual)) {
          visual = refined;
        }
      } else if (!visual) {
        visual = this.pendingVisualLatest;
      }
      if (epoch !== this.visualEpoch || this.closed) return;
      if (!shouldRefine && this.pendingVisualTurn === turnId && visual) {
        this.pendingVisualLatest = null;
        this.pendingVisualTurn = '';
        return;
      }
      this.pendingVisualLatest = null;
      this.pendingVisualTurn = '';
      if (visual && (visual.kind !== 'none' || visual.clear || !this.currentVisual)) {
        this.sendVisualPayload(turnId, visual);
      } else {
        this.logger(JSON.stringify({ event: 'visual_payload_skipped', session: this.sessionId.slice(0, 12), turn: String(turnId || '').slice(0, 12) }));
      }
    } catch {}
  }

  buildMaterialContext(query = '', limit = 3000) {
    try {
      if (this.materialWiki) return queryMaterialWiki(this.materialWiki, query, limit);
      return getMaterialContext(this.materials || [], query, limit);
    } catch { return ''; }
  }

  addMaterial(material) {
    if (!Array.isArray(this.materials)) this.materials = [];
    if (this.materials.length >= 5) throw Object.assign(Error('最多保留 5 份资料，请先移除不需要的资料'), { status: 400, code: 'too_many_materials' });
    const mat = {
      id: String(material?.id || ('mat_' + shortId('m'))).slice(0, 40),
      name: String(material?.name || '未命名资料').slice(0, 80),
      kind: String(material?.kind || 'text').slice(0, 16),
      url: material?.url ? String(material.url).slice(0, 300) : '',
      pages: (Array.isArray(material?.pages) ? material.pages : []).slice(0, 40).map(p => ({ title: String(p?.title || '').slice(0, 80), text: String(p?.text || '').slice(0, 8000) })),
      chars: Number(material?.chars) || 0,
      preview: String(material?.preview || '').slice(0, 240),
      addedAt: this.now()
    };
    this.materials.push(mat);
    this.materialWiki = buildMaterialWiki(this.materials);
    const summary = { id: mat.id, name: mat.name, kind: mat.kind, pages: mat.pages.length, chars: mat.chars, preview: mat.preview, titles: mat.pages.map(p => p.title).slice(0, 6), wikiChunks: this.materialWiki.chunks.length };
    this.sendJson({ type: 'material_ready', material: summary });
    if (this.upstreamReady && this.callMode !== 'listen') {
      try { this.sendUpstream({ type: 'session.update', event_id: shortId('evt_mat'), session: { instructions: this.buildInstructions() } }); } catch {}
    }
    this.logger(JSON.stringify({ event: 'material_ready', session: this.sessionId.slice(0, 12), kind: mat.kind, pages: mat.pages.length, chars: mat.chars, wikiChunks: this.materialWiki.chunks.length, wikiMs: this.materialWiki.buildMs }));
    return summary;
  }

  listenTranscriptText() {
    const segs = (this.meeting?.segments || []).map(s => s.text).filter(Boolean);
    const partial = String(this.user?.text || '').trim();
    return [...segs.slice(-12), partial].filter(Boolean).join('；').slice(-1800);
  }

  maybePlanListenVisual() {
    if (this.closed || this.callMode !== 'listen' || !this.meeting?.active || this.meeting.paused || this.meetingSummaryBusy) return;
    if (this.listenVisualBusy || typeof this.config.planVisual !== 'function') return;
    const now = this.now();
    if (now < (this.listenVisualNextAllowedAt || 0)) return;
    const transcript = this.listenTranscriptText();
    if (!transcript || transcript.length < 6) return;
    const first = !this.listenVisualLastSuccessAt;
    const sinceFirst = this.meeting.firstSpeechAt ? now - this.meeting.firstSpeechAt : 0;
    const sinceSuccess = this.listenVisualLastSuccessAt ? now - this.listenVisualLastSuccessAt : Infinity;
    const newChars = transcript.length - (this.listenVisualLastChars || 0);
    if (first) {
      if (sinceFirst < 1200) return;
    } else if (sinceSuccess < 12000 || newChars < 20) return;
    this.listenVisualBusy = true;
    this.listenVisualNextAllowedAt = now + 1500;
    const epoch = this.meetingEpoch;
    const controller = new AbortController();
    this.listenVisualController = controller;
    this.logger(JSON.stringify({ event: 'listen_visual_start', session: this.sessionId.slice(0, 12), chars: transcript.length, first }));
    Promise.resolve().then(() => this.config.planVisual({
      question: '正在进行的会议旁听：实时整理当前讨论议题的结构图，按最新发言持续更新，不要等会议结束',
      answer: `会议当前讨论要点：${transcript}`,
      knowledge: transcript,
      currentVisual: this.currentVisual,
      phase: 'final', explicitDraw: false, signal: controller.signal
    })).then((visual) => {
      if (this.listenVisualController === controller) this.listenVisualController = null;
      this.listenVisualBusy = false;
      if (this.closed || epoch !== this.meetingEpoch || this.callMode !== 'listen' || !this.meeting.active || this.meeting.paused) return;
      if (!visual || (visual.kind === 'none' && !visual.clear)) {
        this.listenVisualNextAllowedAt = this.now() + 2000;
        return;
      }
      this.listenVisualLastSuccessAt = this.now();
      this.listenVisualLastChars = transcript.length;
      this.sendVisualPayload('listen_' + shortId('v'), visual);
      this.logger(JSON.stringify({ event: 'listen_visual_sent', session: this.sessionId.slice(0, 12), template: visual.template || '', chars: transcript.length }));
    }).catch(() => {
      if (this.listenVisualController === controller) this.listenVisualController = null;
      this.listenVisualBusy = false;
      this.listenVisualNextAllowedAt = this.now() + 2000;
    });
  }

  sendTopicStub(text) {
    const raw = String(text || '').replace(/[\s，。！？；：、,.!?;:]+/g, ' ').trim();
    if (!raw) return;
    const topic = (raw.replace(/^(请|帮我|帮忙|麻烦|我们|来|想|聊聊|讲讲|说说|讨论一下|聊一下|聊一聊|画一下|画个|画一张|分析一下|解释一下|什么是|关于)+/, '').trim() || raw).slice(0, 26);
    if (!topic) return;
    const subtitle = '主题已锁定，正在按对话逐步细化';
    this.sendJson({
      type: 'visual_payload', turnId: 'stub_' + shortId('v'),
      visual: { kind: 'topic', kindLabel: '主题草图', title: topic, subtitle, template: 'topic_stub', stub: true, source: 'model', slots: { title: topic, subtitle } }
    });
    this.logger(JSON.stringify({ event: 'visual_topic_stub', session: this.sessionId.slice(0, 12), chars: topic.length }));
  }

  resetMeeting(active = true) {
    this.meetingEpoch = (this.meetingEpoch || 0) + 1;
    try { this.listenVisualController?.abort(); } catch {}
    this.listenVisualController = null;
    this.listenVisualBusy = false;
    this.listenVisualLastSuccessAt = 0;
    this.listenVisualLastChars = 0;
    this.listenVisualNextAllowedAt = 0;
    this.meeting = { active: !!active, paused: false, startedAt: this.now(), endedAt: 0, segments: [], firstSpeechAt: 0, stubSent: false };
  }

  stopGreeting() {
    if (this.greetingTimer) { clearTimeout(this.greetingTimer); this.greetingTimer = null; }
    if (this.greetingSendTimer) { clearTimeout(this.greetingSendTimer); this.greetingSendTimer = null; }
    this.greetingPcm = null;
    this.greetingOffset = 0;
    this.greetingTurnId = null;
  }

  setMeetingMode(mode, { fresh = false } = {}) {
    if (this.closed) return;
    const next = mode === 'listen' ? 'listen' : 'chat';
    if (next === 'listen') {
      this.cancelPendingVisual();
      this.cancelOutputEnd();
      try { this.toolController?.abort(); } catch {}
      this.toolController = null;
      this.toolPending = 0;
      this.resetAssistantForBarge();
      this.stopGreeting();
      this.playbackGuardUntil = 0;
      this.gateEchoBaseline = 0;
      this.turnEchoPeakRms = 0;
      this.gateLoudFrames = 0;
      this.bargeFrames = [];
      if (fresh || !this.meeting.active) this.resetMeeting(true);
      this.callMode = 'listen';
      const state = this.meeting.paused ? 'paused' : 'recording';
      this.sendJson({ type: 'audio_clear', reason: 'mode_listen' });
      this.sendJson({ type: 'mode_changed', mode: 'listen', state });
      this.sendJson({ type: 'meeting_state', state, segments: this.meeting.segments.length, startedAt: this.meeting.startedAt });
      this.setState('listening', state === 'paused' ? '旁听已暂停' : '旁听记录中');
      this.logger(JSON.stringify({ event: 'meeting_mode_changed', session: this.sessionId.slice(0, 12), mode: 'listen', state }));
      return;
    }
    try { this.listenVisualController?.abort(); } catch {}
    this.listenVisualController = null;
    this.listenVisualBusy = false;
    this.meeting.active = false;
    this.meeting.paused = false;
    this.callMode = 'chat';
    this.discardOutput = true;
    this.discardOutputUntil = this.now() + 800;
    this.sendJson({ type: 'mode_changed', mode: 'chat', state: 'listening' });
    this.setState('listening', '我在听，继续说。');
    this.logger(JSON.stringify({ event: 'meeting_mode_changed', session: this.sessionId.slice(0, 12), mode: 'chat' }));
  }

  handleListenControl(action) {
    if (this.closed) return;
    if (action === 'pause') {
      this.meeting.paused = true;
      this.sendJson({ type: 'meeting_state', state: 'paused', segments: this.meeting.segments.length, startedAt: this.meeting.startedAt });
      this.setState('listening', '旁听已暂停');
      return;
    }
    if (action === 'resume' || action === 'start') {
      if (action === 'start' || !this.meeting.active) this.resetMeeting(true);
      else this.meeting.paused = false;
      this.callMode = 'listen';
      this.sendJson({ type: 'meeting_state', state: 'recording', segments: this.meeting.segments.length, startedAt: this.meeting.startedAt });
      this.setState('listening', '旁听记录中');
      return;
    }
    if (action === 'finish') {
      this.finishMeeting().catch(() => {});
    }
  }

  async finishMeeting() {
    if (this.closed || this.meetingSummaryBusy) return;
    this.meetingSummaryBusy = true;
    try { this.listenVisualController?.abort(); } catch {}
    this.listenVisualController = null;
    this.listenVisualBusy = false;
    const epoch = this.meetingEpoch;
    this.meeting.active = false;
    this.meeting.paused = false;
    this.meeting.endedAt = this.now();
    const segments = this.meeting.segments.slice();
    this.sendJson({ type: 'meeting_state', state: 'summarizing', segments: segments.length });
    this.setState('thinking', '正在整理会议纪要…');
    try {
      const summarize = typeof this.config.summarizeMeeting === 'function' ? this.config.summarizeMeeting : null;
      let result = null;
      if (summarize) result = await summarize({ segments, startedAt: this.meeting.startedAt, endedAt: this.meeting.endedAt });
      if (this.closed || epoch !== this.meetingEpoch || this.callMode !== 'listen') return;
      const minutes = result?.minutes || { topic: '旁听记录', conclusions: [], todos: [], risks: [], metrics: [], quotes: segments.slice(0, 5).map(s => s.text), range: { startedAt: this.meeting.startedAt, endedAt: this.meeting.endedAt, segments: segments.length } };
      const markdown = result?.markdown || '';
      this.sendJson({ type: 'meeting_summary', minutes, markdown, degraded: result?.degraded !== false, segments: segments.length });
      this.sendJson({ type: 'meeting_state', state: 'summary_ready', segments: segments.length });
      this.setState('listening', segments.length ? '纪要已生成' : '还没有旁听到内容');
      this.logger(JSON.stringify({ event: 'meeting_summary_sent', session: this.sessionId.slice(0, 12), segments: segments.length, degraded: result?.degraded !== false }));
      if (typeof this.config.planVisual === 'function' && segments.length) {
        const m = minutes || {};
        const summaryLines = [
          m.topic ? `主题：${m.topic}` : '',
          ...(Array.isArray(m.conclusions) ? m.conclusions.map(x => `结论：${x}`) : []),
          ...(Array.isArray(m.todos) ? m.todos.map(t => `待办：${t.item || t}`) : []),
          ...(Array.isArray(m.risks) ? m.risks.map(x => `风险：${x}`) : [])
        ].filter(Boolean).join('；');
        const transcript = segments.map(s => s.text).join('；').slice(0, 3000);
        try {
          const visual = await this.config.planVisual({
            question: `根据会议纪要整理核心议题、结论与待办结构：${String(m.topic || '').slice(0, 30)}`,
            answer: (summaryLines || transcript).slice(0, 2500),
            knowledge: transcript,
            currentVisual: this.currentVisual,
            phase: 'final', explicitDraw: false
          });
          if (!this.closed && epoch === this.meetingEpoch && this.callMode === 'listen' && visual && (visual.kind !== 'none' || visual.clear)) this.sendVisualPayload('meet_' + shortId('sum'), visual);
        } catch {}
      }
    } catch {} finally {
      this.meetingSummaryBusy = false;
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
    if (this.greetingSendTimer) { clearTimeout(this.greetingSendTimer); this.greetingSendTimer = null; }
    this.greetingPcm = null;
    this.greetingOffset = 0;
    this.cancelOutputEnd();
    try {
      if (this.upstream && this.upstream.readyState === WS_OPEN) {
        this.upstream.send(JSON.stringify({ type: 'session.close', event_id: 'evt_close_' + shortId('e') }));
      }
    } catch {}
    try { this.upstream?.close(); } catch {}
    this.upstream = null;
    try { this.ws?.close?.(1000, reason); } catch {}
    this.cancelPendingVisual();
    try { this.toolController?.abort(); } catch {}
    this.toolController = null;
    if (this.toolQcaSessionId) {
      try { this.config.qcaBrain?.closeSession?.(this.toolQcaSessionId, { cancel: true }); } catch {}
      this.toolQcaSessionId = '';
      this.toolQcaLastEventId = '';
    }
    this.deps.onClose?.(this, reason);
  }
}
