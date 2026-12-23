(() => {
  'use strict';

  const els = {
    shell: document.getElementById('callShell'),
    statusPill: document.getElementById('statusPill'),
    statusText: document.getElementById('statusText'),
    orb: document.getElementById('orb'),
    timer: document.getElementById('timer'),
    hint: document.getElementById('hint'),
    userCaption: document.getElementById('userCaption'),
    assistantCaption: document.getElementById('assistantCaption'),
    joinPanel: document.getElementById('joinPanel'),
    hubLink: document.getElementById('hubLink'),
    startBtn: document.getElementById('startBtn'),
    startBtnText: document.getElementById('startBtnText'),
    errorText: document.getElementById('errorText'),
    controls: document.getElementById('controls'),
    muteBtn: document.getElementById('muteBtn'),
    hangupBtn: document.getElementById('hangupBtn'),
    interruptBtn: document.getElementById('interruptBtn')
  };

  const stateLabels = {
    idle: '未开始', connecting: '连接中', ready: '准备中', listening: '在听你说',
    thinking: '小詹在想', speaking: '小詹在说', ended: '已结束'
  };

  const app = {
    ws: null, stream: null, inputCtx: null, outputCtx: null, source: null, processor: null,
    activeSources: new Set(), nextPlayTime: 0, playing: false,
    muted: false, running: false, startedAt: 0, timerHandle: null,
    userBuffer: new Uint8Array(0), resamplePhase: 0, sessionId: null,
    currentTurnId: null, lastAssistantText: '', audioTurnId: null, audioEndedTurnId: null,
    dialing: false, dialTimer: null, dialSources: [], dialBuffer: null, dialStartedAt: 0
  };
  const DIAL_MIN_MS = 4200;

  function ensureOutputContext() {
    if (!app.outputCtx) {
      try {
        app.outputCtx = new (window.AudioContext || window.webkitAudioContext)();
      } catch (e) { app.outputCtx = null; }
    }
    if (app.outputCtx && app.outputCtx.state === 'suspended') {
      app.outputCtx.resume().catch(() => {});
    }
    return app.outputCtx;
  }

  function startDialTone() {
    stopDialTone();
    const ctx = ensureOutputContext();
    if (!ctx) return;
    try {
      if (!app.dialBuffer) {
        const sampleRate = 24000;
        const samples = Math.floor(sampleRate * 0.52);
        const buffer = ctx.createBuffer(1, samples, sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < samples; i++) {
          const t = i / sampleRate;
          const env = Math.min(1, i / (sampleRate * 0.018), (samples - i) / (sampleRate * 0.05));
          const tone = Math.sin(2 * Math.PI * 440 * t) * 0.5 + Math.sin(2 * Math.PI * 480 * t) * 0.5;
          data[i] = tone * 0.28 * Math.max(0, env);
        }
        app.dialBuffer = buffer;
      }
      app.dialing = true;
      app.dialStartedAt = Date.now();
      if (els.joinPanel) els.joinPanel.classList.add('dialing');
      const wrap = els.joinPanel?.querySelector('.dial-wrap');
      if (wrap) wrap.classList.add('dialing');
      const schedule = () => {
        if (!app.dialing || !app.outputCtx) return;
        try {
          const src = app.outputCtx.createBufferSource();
          src.buffer = app.dialBuffer;
          src.connect(app.outputCtx.destination);
          src.start(app.outputCtx.currentTime + 0.02);
          app.dialSources.push(src);
          src.onended = () => { app.dialSources = app.dialSources.filter(s => s !== src); };
        } catch (e) {}
        app.dialTimer = setTimeout(schedule, 1500);
      };
      schedule();
    } catch (e) {
      app.dialing = false;
    }
  }

  function stopDialTone() {
    app.dialing = false;
    if (app.dialTimer) { clearTimeout(app.dialTimer); app.dialTimer = null; }
    for (const src of app.dialSources) { try { src.stop(); } catch (e) {} }
    app.dialSources = [];
    const wrap = els.joinPanel?.querySelector('.dial-wrap');
    if (wrap) wrap.classList.remove('dialing');
  }

  const params = new URLSearchParams(location.search);
  const codeFromUrl = params.get('code') || '';

  function setState(state, hint) {
    els.statusPill.dataset.state = state;
    els.orb.dataset.state = state;
    els.statusText.textContent = stateLabels[state] || state;
    if (hint) els.hint.textContent = hint;
  }

  function setCaption(el, text) {
    if (!text) { el.hidden = true; el.querySelector('p').textContent = ''; return; }
    el.hidden = false;
    el.querySelector('p').textContent = text;
  }

  function fmtTime(ms) {
    const sec = Math.max(0, Math.floor(ms / 1000));
    return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0');
  }

  function startTimer() {
    app.startedAt = Date.now();
    stopTimer();
    app.timerHandle = setInterval(() => { els.timer.textContent = fmtTime(Date.now() - app.startedAt); }, 500);
  }
  function stopTimer() { if (app.timerHandle) clearInterval(app.timerHandle); app.timerHandle = null; }

  function showHubLink(href, text) {
    els.hubLink.href = href;
    els.hubLink.textContent = text;
    els.hubLink.hidden = false;
  }

  async function startCall() {
    if (app.running) return;
    showError('');
    els.hubLink.hidden = true;
    if (!navigator.mediaDevices?.getUserMedia) { showError('当前浏览器不支持麦克风，请用 Safari / Chrome 打开 HTTPS 页面。'); return; }
    els.startBtn.disabled = true;
    els.startBtnText.textContent = '正在拨号…';
    startDialTone();
    setState('connecting', '正在连接小詹…');
    try {
      const sessionResponse = await fetch('/voice-call/session', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code: codeFromUrl, client: 'web' })
      });
      const session = await sessionResponse.json().catch(() => ({}));
      if (!sessionResponse.ok) {
        const map = {
          learning_login_required: '请先登录 AI 学习中心，再从「AI资源 → 与小詹对话」进入。',
          learning_access_required: '语音通话面向已开通付费学习权限的学员；你也可以先报名 AI 私塾试听课，开通后再来使用。',
          learning_auth_unavailable: '学习中心登录校验暂时不可用，请稍后再试。',
          invalid_access_code: '访问码不对，请核对后再试。',
          access_code_required: '请先登录 AI 学习中心。',
          rate_limited: '尝试次数较多，请稍后再试。',
          too_many_calls: '当前通话人数较多，请稍后再试。',
          voice_call_not_configured: '语音通话服务尚未开通。'
        };
        if (session.error === 'learning_login_required' || session.error === 'access_code_required') {
          showHubLink('/', '去 AI 学习中心登录');
        } else if (session.error === 'learning_access_required') {
          showHubLink('/course/enroll', '报名 AI 私塾试听课');
        }
        throw new Error(map[session.error] || '无法开始通话，请稍后再试。');
      }
      app.sessionId = session.sessionId;
      const outputCtx = ensureOutputContext();
      if (outputCtx) await outputCtx.resume().catch(() => {});
      const inputCtx = new (window.AudioContext || window.webkitAudioContext)();
      await inputCtx.resume().catch(() => {});
      app.inputCtx = inputCtx;

      app.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 }
      });
      connectSocket(session.wsPath, session.limits);
    } catch (error) {
      console.error('start call failed', error);
      showError(error?.name === 'NotAllowedError' ? '需要麦克风权限才能通话，请在浏览器里允许麦克风。' : (error?.message || '无法开始通话，请稍后再试。'));
      setState('idle', '点击下方电话按钮，戴上耳机体验更自然，随时插话就能打断我。');
      els.startBtn.disabled = false;
      els.startBtnText.textContent = '拨打小詹';
      stopDialTone();
      cleanupMedia();
    }
  }

  function connectSocket(wsPath, limits) {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(proto + '//' + location.host + wsPath);
    ws.binaryType = 'arraybuffer';
    app.ws = ws;
    app.running = true;
    ws.onopen = () => {
      const finishOpen = () => {
        if (ws.readyState !== WebSocket.OPEN) return;
        stopDialTone();
        ws.send(JSON.stringify({ type: 'start', greet: true }));
        startMicCapture();
        els.joinPanel.hidden = true;
        els.controls.hidden = false;
        startTimer();
        setState('ready', '正在准备语音识别…');
        els.startBtn.disabled = false;
        els.startBtnText.textContent = '拨打小詹';
      };
      const remaining = Math.max(0, DIAL_MIN_MS - (Date.now() - (app.dialStartedAt || Date.now())));
      if (remaining > 0) setTimeout(finishOpen, remaining);
      else finishOpen();
    };
    ws.onmessage = (event) => {
      if (typeof event.data === 'string') {
        try { handleEvent(JSON.parse(event.data)); } catch (error) { console.warn('bad event', error); }
      } else {
        playPcm(event.data);
      }
    };
    ws.onerror = () => { if (app.running) showError('连接出现波动，请检查网络。'); };
    ws.onclose = () => {
      if (app.running) endCall('连接已断开');
    };
    if (limits) els.timer.title = '最长 ' + Math.round((limits.maxCallMs || 900000) / 60000) + ' 分钟';
  }

  function sendJson(payload) {
    if (app.ws && app.ws.readyState === WebSocket.OPEN) app.ws.send(JSON.stringify(payload));
  }

  function handleEvent(message) {
    switch (message.type) {
      case 'ready':
        if (els.joinPanel && !els.joinPanel.hidden) break;
        setState('listening', '已经接通，直接说话就行；我说话时你可以随时插话。');
        break;
      case 'state':
        if (message.state === 'thinking') { setState('thinking', '小詹正在想，你随时可以打断。'); }
        else if (message.state === 'speaking') { setState('speaking', '小詹在说，直接开口就能打断。'); }
        else if (message.state === 'listening') { setState('listening', '我在听，继续说。'); }
        else if (message.state === 'user_speaking') { setState('listening', '我在听…'); }
        break;
      case 'user_transcript_partial':
        setCaption(els.userCaption, message.text || '');
        break;
      case 'user_transcript':
        app.currentTurnId = message.turnId || app.currentTurnId;
        setCaption(els.userCaption, message.text || '');
        if (message.ignored !== 'filler' && !message.final) setState('thinking');
        break;
      case 'assistant_text':
        app.lastAssistantText = message.text || '';
        setCaption(els.assistantCaption, message.text || '');
        break;
      case 'audio_start':
        app.audioEndedTurnId = null;
        stopPlayback();
        app.audioTurnId = message.turnId || null;
        if (!app.lastAssistantText) setCaption(els.assistantCaption, '');
        break;
      case 'audio_clear':
        app.audioTurnId = null;
        app.audioEndedTurnId = null;
        stopPlayback();
        break;
      case 'audio_end':
        app.audioEndedTurnId = message.turnId || app.audioTurnId;
        maybeSignalPlaybackEnded();
        break;
      case 'interrupted':
        app.audioTurnId = null;
        app.audioEndedTurnId = null;
        stopPlayback();
        setState('listening', '好，你说。');
        break;
      case 'error':
        if (message.message) showError(message.message);
        break;
      case 'ended':
        endCall(message.reason || '通话已结束');
        break;
      default:
        break;
    }
  }

  function startMicCapture() {
    const ctx = app.inputCtx;
    const source = ctx.createMediaStreamSource(app.stream);
    const processor = ctx.createScriptProcessor(4096, 1, 1);
    const targetRate = 16000;
    const ratio = ctx.sampleRate / targetRate;
    app.resamplePhase = 0;
    processor.onaudioprocess = (event) => {
      if (!app.running || app.muted) return;
      const input = event.inputBuffer.getChannelData(0);
      const outLen = Math.floor((input.length - app.resamplePhase) / ratio);
      if (outLen <= 0) return;
      const pcm = new Int16Array(outLen);
      for (let i = 0; i < outLen; i++) {
        const pos = app.resamplePhase + i * ratio;
        const idx = Math.floor(pos);
        const frac = pos - idx;
        const a = input[idx] || 0;
        const b = input[Math.min(idx + 1, input.length - 1)] || 0;
        const sample = a + (b - a) * frac;
        const clamped = Math.max(-1, Math.min(1, sample));
        pcm[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
      }
      app.resamplePhase = (app.resamplePhase + outLen * ratio) % ratio;
      appendAndSend(new Uint8Array(pcm.buffer));
    };
    source.connect(processor);
    const muteGain = ctx.createGain();
    muteGain.gain.value = 0;
    processor.connect(muteGain);
    muteGain.connect(ctx.destination);
    app.source = source;
    app.processor = processor;
  }

  function appendAndSend(bytes) {
    const merged = new Uint8Array(app.userBuffer.length + bytes.length);
    merged.set(app.userBuffer, 0);
    merged.set(bytes, app.userBuffer.length);
    const frameBytes = 1280; // 40 ms at 16 kHz mono 16-bit
    let offset = 0;
    while (merged.length - offset >= frameBytes) {
      const frame = merged.slice(offset, offset + frameBytes);
      if (app.ws && app.ws.readyState === WebSocket.OPEN) app.ws.send(frame.buffer);
      offset += frameBytes;
    }
    app.userBuffer = merged.slice(offset);
  }

  function playPcm(arrayBuffer) {
    if (!app.outputCtx) return;
    const ctx = app.outputCtx;
    const view = new DataView(arrayBuffer);
    const samples = Math.floor(view.byteLength / 2);
    if (!samples) return;
    const buffer = ctx.createBuffer(1, samples, 24000);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < samples; i++) channel[i] = view.getInt16(i * 2, true) / 32768;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);
    const startAt = Math.max(ctx.currentTime + 0.06, app.nextPlayTime || 0);
    src.start(startAt);
    app.nextPlayTime = startAt + buffer.duration;
    app.activeSources.add(src);
    app.playing = true;
    src.onended = () => {
      app.activeSources.delete(src);
      if (!app.activeSources.size) { app.playing = false; maybeSignalPlaybackEnded(); }
    };
  }

  function maybeSignalPlaybackEnded() {
    if (!app.running || !app.audioEndedTurnId || app.activeSources.size > 0) return;
    const turnId = app.audioEndedTurnId;
    app.audioEndedTurnId = null;
    app.audioTurnId = null;
    sendJson({ type: 'playback_ended', turnId });
  }

  function stopPlayback() {
    for (const src of app.activeSources) {
      try { src.stop(); } catch {}
    }
    app.activeSources.clear();
    app.nextPlayTime = 0;
    app.playing = false;
  }

  function toggleMute() {
    app.muted = !app.muted;
    els.muteBtn.classList.toggle('active', app.muted);
    els.muteBtn.querySelector('.label').textContent = app.muted ? '已静音' : '静音';
    if (app.muted) {
      setState('listening', '已静音。点一下恢复说话。');
    } else {
      setState('listening', '已恢复，继续说。');
    }
  }

  function interrupt() {
    sendJson({ type: 'interrupt' });
    stopPlayback();
    setState('listening', '好，你说。');
  }

  function cleanupMedia() {
    stopDialTone();
    stopPlayback();
    stopTimer();
    try { app.processor?.disconnect(); } catch {}
    try { app.source?.disconnect(); } catch {}
    try { app.stream?.getTracks().forEach(track => track.stop()); } catch {}
    try { app.inputCtx?.close(); } catch {}
    try { app.outputCtx?.close(); } catch {}
    app.processor = null; app.source = null; app.stream = null; app.inputCtx = null; app.outputCtx = null;
    app.dialBuffer = null;
    app.userBuffer = new Uint8Array(0);
    app.running = false;
  }

  function endCall(reason) {
    if (!app.running && !app.ws) {
      els.joinPanel.hidden = false; els.controls.hidden = true;
      return;
    }
    app.running = false;
    try { app.ws?.close(); } catch {}
    app.ws = null;
    cleanupMedia();
    setState('ended', reason === 'client_hangup' ? '通话已结束，想聊随时再打给我。' : (reason || '通话已结束'));
    els.controls.hidden = true;
    els.joinPanel.hidden = false;
    els.startBtn.disabled = false;
    els.startBtnText.textContent = '再打一次';
  }

  function showError(message) {
    els.errorText.textContent = message || '';
  }

  els.startBtn.addEventListener('click', startCall);
  els.hangupBtn.addEventListener('click', () => { sendJson({ type: 'stop' }); endCall('client_hangup'); });
  els.muteBtn.addEventListener('click', toggleMute);
  els.interruptBtn.addEventListener('click', interrupt);
  window.addEventListener('beforeunload', () => { try { sendJson({ type: 'stop' }); app.ws?.close(); } catch {} });
})();
