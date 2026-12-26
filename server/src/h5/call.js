(() => {
  'use strict';

  const els = {
    shell: document.getElementById('callShell'),
    leftPane: document.getElementById('leftPane'),
    statusPill: document.getElementById('statusPill'),
    statusCode: document.getElementById('statusCode'),
    statusText: document.getElementById('statusText'),
    orb: document.getElementById('orb'),
    reactorCanvas: document.getElementById('reactorCanvas'),
    timer: document.getElementById('timer'),
    hint: document.getElementById('hint'),
    captions: document.getElementById('captions'),
    userCaption: document.getElementById('userCaption'),
    userBubble: document.getElementById('userBubble'),
    assistantCaption: document.getElementById('assistantCaption'),
    assistantBubble: document.getElementById('assistantBubble'),
    conceptEntry: document.getElementById('conceptEntry'),
    conceptEntryText: document.getElementById('conceptEntryText'),
    joinPanel: document.getElementById('joinPanel'),
    hubLink: document.getElementById('hubLink'),
    startBtn: document.getElementById('startBtn'),
    startBtnText: document.getElementById('startBtnText'),
    errorText: document.getElementById('errorText'),
    controls: document.getElementById('controls'),
    muteBtn: document.getElementById('muteBtn'),
    interruptBtn: document.getElementById('interruptBtn'),
    hangupBtn: document.getElementById('hangupBtn'),
    canvasPane: document.getElementById('canvasPane'),
    holoCanvas: document.getElementById('holoCanvas'),
    canvasEmpty: document.getElementById('canvasEmpty'),
    canvasUpdated: document.getElementById('canvasUpdated'),
    canvasScan: document.getElementById('canvasScan'),
    canvasCurrent: document.getElementById('canvasCurrent'),
    canvasKind: document.getElementById('canvasKind'),
    canvasTitle: document.getElementById('canvasTitle'),
    canvasTrail: document.getElementById('canvasTrail'),
    canvasTrailText: document.getElementById('canvasTrailText'),
    visualBackBtn: document.getElementById('visualBackBtn'),
    execToggle: document.getElementById('execToggle'),
    execBrief: document.getElementById('execBrief'),
    execPeek: document.getElementById('execPeek'),
    execBody: document.getElementById('execBody'),
    execMini: document.getElementById('execMini'),
    execCopy: document.getElementById('execCopy'),
    execChevron: document.getElementById('execChevron'),
    execRec: document.getElementById('execRec'),
    execMetrics: document.getElementById('execMetrics'),
    execRisksWrap: document.getElementById('execRisksWrap'),
    execRisks: document.getElementById('execRisks'),
    execActionsWrap: document.getElementById('execActionsWrap'),
    execActions: document.getElementById('execActions'),
    execSource: document.getElementById('execSource'),
    execBoundary: document.getElementById('execBoundary'),
    leftPane: document.getElementById('leftPane'),
    paneResizer: document.getElementById('paneResizer'),
    maxCanvasBtn: document.getElementById('maxCanvasBtn'),
    restoreLeftBtn: document.getElementById('restoreLeftBtn'),
    zoomOutBtn: document.getElementById('zoomOutBtn'),
    zoomInBtn: document.getElementById('zoomInBtn'),
    fitBtn: document.getElementById('fitBtn'),
    zoomLabel: document.getElementById('zoomLabel'),
    taskCards: document.getElementById('taskCards'),
    taskCardsList: document.getElementById('taskCardsList'),
    taskCardsToggle: document.getElementById('taskCardsToggle'),
    taskCardsChevron: document.getElementById('taskCardsChevron'),
    taskCardsPeek: document.getElementById('taskCardsPeek'),
    taskCardCount: document.getElementById('taskCardCount'),
    taskCardPeekCount: document.getElementById('taskCardPeekCount'),
    modeChatBtn: document.getElementById('modeChatBtn'),
    modeListenBtn: document.getElementById('modeListenBtn'),
    listenPanel: document.getElementById('listenPanel'),
    listenDot: document.getElementById('listenDot'),
    listenState: document.getElementById('listenState'),
    listenCount: document.getElementById('listenCount'),
    listenPauseBtn: document.getElementById('listenPauseBtn'),
    listenFinishBtn: document.getElementById('listenFinishBtn'),
    meetingPanel: document.getElementById('meetingPanel'),
    meetingTopic: document.getElementById('meetingTopic'),
    meetingMeta: document.getElementById('meetingMeta'),
    meetingBody: document.getElementById('meetingBody'),
    meetingCopyBtn: document.getElementById('meetingCopyBtn'),
    meetingCloseBtn: document.getElementById('meetingCloseBtn'),
    materialAddBtn: document.getElementById('materialAddBtn'),
    materialCount: document.getElementById('materialCount'),
    materialModal: document.getElementById('materialModal'),
    materialModalCard: document.getElementById('materialModalCard'),
    materialModalClose: document.getElementById('materialModalClose'),
    materialTabFile: document.getElementById('materialTabFile'),
    materialTabUrl: document.getElementById('materialTabUrl'),
    materialPaneFile: document.getElementById('materialPaneFile'),
    materialPaneUrl: document.getElementById('materialPaneUrl'),
    materialPickBtn: document.getElementById('materialPickBtn'),
    materialInput: document.getElementById('materialInput'),
    materialUrlRow: document.getElementById('materialUrlRow'),
    materialUrlInput: document.getElementById('materialUrlInput'),
    materialUrlSend: document.getElementById('materialUrlSend'),
    materialList: document.getElementById('materialList'),
    materialStatus: document.getElementById('materialStatus'),
    conceptMask: document.getElementById('conceptMask'),
    conceptSheet: document.getElementById('conceptSheet'),
    conceptTabs: document.getElementById('conceptTabs'),
    conceptCategory: document.getElementById('conceptCategory'),
    conceptTerm: document.getElementById('conceptTerm'),
    conceptMatched: document.getElementById('conceptMatched'),
    conceptDefinition: document.getElementById('conceptDefinition'),
    conceptAnalogy: document.getElementById('conceptAnalogy'),
    conceptAnalogyText: document.getElementById('conceptAnalogyText'),
    conceptSource: document.getElementById('conceptSource'),
    conceptCopy: document.getElementById('conceptCopy'),
    conceptClose: document.getElementById('conceptClose')
  };

  const stateLabels = {
    idle: '未开始', connecting: '连接中', ready: '准备中', listening: '在听你说',
    thinking: '小詹在想', speaking: '小詹在说', ended: '已结束'
  };
  const stateCodes = {
    idle: '待机', connecting: '连接', ready: '准备', listening: '在听',
    thinking: '推演', speaking: '播报', ended: '结束'
  };
  const CARD_STATUS = {
    success: { label: '已办成', glyph: '成' },
    submitted: { label: '已提交', glyph: '提' },
    query_result: { label: '已查到', glyph: '查' },
    pending: { label: '待确认', glyph: '待' },
    failed: { label: '未完成', glyph: '否' }
  };
  const CARD_TYPES = { query: '查询结果', registration: '报名结果', submission: '提交结果', action: '办理事项', receipt: '办理凭证' };
  const DIAL_MIN_MS = 2200;
  const VISUAL_STAGE_W = 480;
  const RECONNECT_DELAYS = [300, 600, 1000, 1500, 2000, 2500, 3000, 3000, 3000, 3000, 3000, 3000];
  const TAIL_SYMBOLS = '01<>/\\_#·';
  const reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  const app = {
    ws: null, stream: null, inputCtx: null, outputCtx: null, source: null, processor: null,
    activeSources: new Set(), nextPlayTime: 0, playing: false, playbackBlocked: false,
    muted: false, running: false, stopping: false, startedAt: 0, timerHandle: null,
    userBuffer: new Uint8Array(0), resamplePhase: 0, sessionId: null, session: null,
    currentTurnId: null, lastAssistantText: '', audioTurnId: null, audioEndedTurnId: null,
    dialing: false, dialTimer: null, dialSources: [], dialBuffer: null, dialStartedAt: 0,
    heartbeatTimer: null, lastPongAt: 0, reconnecting: false, reconnectInFlight: false,
    reconnectAttempts: 0, reconnectTimer: null, reconnectRunner: null,
    visualPlan: null, visualElapsed: 0, visualRaf: null, visualAnimating: false,
    ctx: null, viewW: 0, viewH: 0, dpr: 1,
    camera: { scale: 1, tx: 0, ty: 0 }, cameraTouched: false,
    pointers: new Map(), pinch: null, drag: null,
    leftCollapsed: false, leftWidth: null, lastLeftWidth: null, reactor: null, reactorStopped: false, updatedTimer: null,
    executive: null, execUserTouched: false, execAutoTimer: null, execCloseTimer: null, execCopyTimer: null,
    taskCards: [], taskCardsCollapsed: false, taskCardCopyTimers: new Map(),
    callMode: 'chat', meetingPaused: false, meetingState: '', meetingSegmentCount: 0,
    meetingSummary: null, meetingMarkdown: '', meetingCopyTimer: null,
    materials: [], pendingMaterials: [], materialBusy: false,
    flashTimer: null, guideTimer: null, guideShown: false, copyTimer: null,
    seenConcepts: new Set(), viewedConcepts: new Set(), conceptMeta: {},
    turn: {
      id: '', targetText: '', segments: [], concepts: [], revealChars: 0,
      final: false, done: false, timer: null, activeConceptId: ''
    },
    activeSheetList: [], activeSheetId: ''
  };
  const params = new URLSearchParams(location.search);
  const codeFromUrl = params.get('code') || '';

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  // ---------- Arc reactor (visual language reference: jarvis-desktop, Apache-2.0) ----------
  class ArcReactor {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.status = 'standby';
      this.volume = 0;
      this.t = 0;
      this.raf = 0;
      this.running = false;
      this.paused = false;
      this.lastFrame = 0;
      this.w = 0;
      this.h = 0;
      this.cx = 0;
      this.cy = 0;
      this.base = 0;
      this.ripples = [];
      this.particles = [];
      this.colors = {
        standby: '#4b9bc6', listening: '#35f0ff', speaking: '#59e3c1',
        thinking: '#ffcc4d', error: '#ff5a6e', connecting: '#5bc8ff'
      };
      this.initParticles();
      this.resize();
      if (!reduceMotion) this.start(); else this.draw();
    }
    initParticles() {
      this.particles = [];
      for (let i = 0; i < 96; i++) {
        this.particles.push({
          angle: Math.random() * Math.PI * 2,
          orbit: 0.62 + Math.pow(Math.random(), 0.8) * 1.05,
          speed: (0.0009 + Math.random() * 0.0034) * (Math.random() < 0.2 ? -1 : 1),
          size: Math.random() < 0.28 ? 2 : 1,
          phase: Math.random() * Math.PI * 2,
          alpha: 0.28 + Math.random() * 0.58
        });
      }
    }
    resize() {
      if (!this.canvas) return;
      const css = this.canvas.clientWidth || 164;
      const size = Math.max(64, Math.round(css / 2));
      if (this.canvas.width !== size || this.canvas.height !== size) {
        this.canvas.width = size;
        this.canvas.height = size;
      }
      this.w = this.h = size;
      this.cx = size / 2;
      this.cy = size / 2;
      this.base = size * 0.34;
      if (!this.running) this.draw();
    }
    color() { return this.colors[this.status] || this.colors.standby; }
    setStatus(status) {
      if (this.status === status) return;
      this.status = status;
      if (status === 'listening' || status === 'speaking' || status === 'thinking') {
        this.ripples.push({ r: this.base * 0.5, a: 0.55 }, { r: this.base * 0.5, a: 0.34 });
      }
      if (!this.running) this.draw();
    }
    setVolume(level) { this.volume = this.volume * 0.7 + clamp(Number(level) || 0, 0, 1) * 0.3; }
    setPaused(paused) {
      this.paused = !!paused;
      if (this.paused) {
        this.stop();
        this.draw();
      } else if (!reduceMotion && !this.running) {
        this.start();
      }
    }
    start() {
      if (this.running || reduceMotion) return;
      this.running = true;
      this.lastFrame = 0;
      const loop = (now) => {
        if (!this.running) return;
        this.raf = requestAnimationFrame(loop);
        if (this.lastFrame && now - this.lastFrame < 32) return;
        this.lastFrame = now;
        this.t += 1;
        this.volume *= 0.965;
        for (const rp of this.ripples) { rp.r += 0.55; rp.a *= 0.94; }
        this.ripples = this.ripples.filter((rp) => rp.a > 0.03).slice(-10);
        this.draw();
      };
      this.raf = requestAnimationFrame(loop);
    }
    stop() {
      this.running = false;
      if (this.raf) cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
    rgba(hex, a) {
      const h = hex.replace('#', '');
      const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
      return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
    }
    draw() {
      const ctx = this.ctx;
      if (!ctx || !this.w) return;
      const { cx, cy, base, t } = this;
      const color = this.color();
      const pulse = 0.86 + Math.sin(t * 0.055) * 0.1 + this.volume * 0.28;
      ctx.clearRect(0, 0, this.w, this.h);

      const ambient = ctx.createRadialGradient(cx, cy, base * 0.1, cx, cy, base * 1.7);
      ambient.addColorStop(0, this.rgba(color, 0.2 + this.volume * 0.12));
      ambient.addColorStop(0.55, this.rgba(color, 0.07));
      ambient.addColorStop(1, this.rgba(color, 0));
      ctx.fillStyle = ambient;
      ctx.fillRect(0, 0, this.w, this.h);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle = this.rgba(color, 0.72);
      ctx.lineWidth = 1.2;
      const rot = t * 0.009;
      for (let i = 0; i < 3; i++) {
        const start = rot + i * (Math.PI * 2 / 3);
        ctx.beginPath();
        ctx.arc(0, 0, base * (0.94 + i * 0.08), start, start + 0.82);
        ctx.stroke();
      }
      ctx.rotate(-rot * 0.65);
      ctx.lineWidth = 1;
      ctx.strokeStyle = this.rgba(color, 0.48);
      for (let i = 0; i < 10; i++) {
        const a = i * (Math.PI * 2 / 10);
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * base * 0.66, Math.sin(a) * base * 0.66);
        ctx.lineTo(Math.cos(a) * base * 0.88, Math.sin(a) * base * 0.88);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(0, 0, base * 0.64, 0, Math.PI * 2);
      ctx.strokeStyle = this.rgba(color, 0.32);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, base * 0.46, 0, Math.PI * 2);
      ctx.strokeStyle = this.rgba(color, 0.58);
      ctx.stroke();

      const core = ctx.createRadialGradient(0, 0, 0, 0, 0, base * 0.52 * pulse);
      core.addColorStop(0, 'rgba(255,255,255,0.95)');
      core.addColorStop(0.28, this.rgba(color, 0.72));
      core.addColorStop(0.7, this.rgba(color, 0.22));
      core.addColorStop(1, this.rgba(color, 0));
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(0, 0, base * 0.58 * pulse, 0, Math.PI * 2);
      ctx.fill();

      for (const p of this.particles) {
        const a = p.angle + t * p.speed;
        const wobble = Math.sin(t * 0.03 + p.phase) * 0.04;
        const x = Math.cos(a) * base * (p.orbit + wobble);
        const y = Math.sin(a) * base * (p.orbit + wobble) * 0.86;
        ctx.fillStyle = this.rgba(color, p.alpha * (0.7 + Math.sin(t * 0.04 + p.phase) * 0.3));
        ctx.fillRect(Math.round(x), Math.round(y), p.size, p.size);
      }

      for (const rp of this.ripples) {
        ctx.beginPath();
        ctx.arc(0, 0, rp.r, 0, Math.PI * 2);
        ctx.strokeStyle = this.rgba(color, rp.a);
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function updateReactorPause() {
    if (!app.reactor) return;
    app.reactor.setPaused(app.leftCollapsed || document.hidden || app.reactorStopped);
  }

  function pulseReactorState(state) {
    if (!app.reactor) return;
    const mapped = state === 'ended' ? 'error'
      : state === 'idle' ? 'standby'
        : state === 'thinking' ? 'thinking'
          : state === 'speaking' ? 'speaking'
            : state === 'listening' ? 'listening' : 'connecting';
    app.reactor.setStatus(mapped);
  }

  function ensureOutputContext() {
    if (!app.outputCtx) {
      try { app.outputCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { app.outputCtx = null; }
    }
    if (app.outputCtx && app.outputCtx.state === 'suspended') app.outputCtx.resume().catch(() => {});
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
          src.onended = () => { app.dialSources = app.dialSources.filter((s) => s !== src); };
        } catch (e) {}
        app.dialTimer = setTimeout(schedule, 1500);
      };
      schedule();
    } catch (e) { app.dialing = false; }
  }

  function stopDialTone() {
    app.dialing = false;
    if (app.dialTimer) { clearTimeout(app.dialTimer); app.dialTimer = null; }
    for (const src of app.dialSources) { try { src.stop(); } catch (e) {} }
    app.dialSources = [];
    const wrap = els.joinPanel?.querySelector('.dial-wrap');
    if (wrap) wrap.classList.remove('dialing');
  }

  function setState(state, hint) {
    if (els.statusPill) els.statusPill.dataset.state = state;
    if (els.orb) els.orb.dataset.state = state;
    if (els.statusCode) els.statusCode.textContent = '[' + (stateCodes[state] || state) + ']';
    if (els.statusText) els.statusText.textContent = stateLabels[state] || state;
    if (hint && els.hint) els.hint.textContent = hint;
    pulseReactorState(state);
    app.reactorStopped = state === 'ended';
    updateReactorPause();
  }

  function scrollCaptions() {
    if (els.captions) els.captions.scrollTop = els.captions.scrollHeight;
  }

  function setUserCaption(text, partial) {
    if (!els.userCaption || !els.userBubble) return;
    const value = String(text || '');
    if (!value) {
      els.userCaption.hidden = true;
      els.userBubble.replaceChildren();
      return;
    }
    els.userCaption.hidden = false;
    els.userBubble.replaceChildren(document.createTextNode(value));
    if (partial) {
      const cursor = document.createElement('span');
      cursor.className = 'asr-cursor';
      cursor.setAttribute('aria-hidden', 'true');
      els.userBubble.appendChild(cursor);
    }
    scrollCaptions();
  }

  function showError(message) { if (els.errorText) els.errorText.textContent = message || ''; }
  function fmtTime(ms) {
    const sec = Math.max(0, Math.floor(ms / 1000));
    return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0');
  }
  function startTimer() {
    app.startedAt = Date.now();
    stopTimer();
    app.timerHandle = setInterval(() => { if (els.timer) els.timer.textContent = fmtTime(Date.now() - app.startedAt); }, 500);
  }
  function stopTimer() { if (app.timerHandle) clearInterval(app.timerHandle); app.timerHandle = null; }

  function showHubLink(href, text) {
    if (!els.hubLink) return;
    els.hubLink.href = href;
    els.hubLink.textContent = text;
    els.hubLink.hidden = false;
  }

  // ---------- Assistant decode, clauses & glossary ----------
  function stopTyping() {
    if (app.turn.timer) { clearInterval(app.turn.timer); app.turn.timer = null; }
  }

  function decodeTail(text, reveal) {
    const slice = String(text || '').slice(0, reveal);
    let h = 2166136261;
    for (let i = 0; i < slice.length; i++) {
      h ^= slice.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    h = h >>> 0 || 1;
    let out = '';
    for (let i = 0; i < 6; i++) {
      h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
      out += TAIL_SYMBOLS[h % TAIL_SYMBOLS.length];
    }
    return out;
  }

  function sliceSegments(segments, limit) {
    const out = [];
    let left = Math.max(0, limit);
    for (const segment of segments || []) {
      if (!segment || left <= 0) break;
      const text = String(segment.text || '');
      if (!text) continue;
      if (text.length <= left) {
        out.push(segment);
        left -= text.length;
      } else {
        out.push(Object.assign({}, segment, {
          key: String(segment.key || 'seg') + '_p' + left,
          type: segment.type === 'concept' ? 'text' : segment.type,
          text: text.slice(0, left)
        }));
        left = 0;
      }
    }
    return out;
  }

  function splitClauses(segments) {
    const clauses = [];
    let current = [];
    const flush = () => { if (current.length) { clauses.push({ segments: current }); current = []; } };
    for (const segment of segments || []) {
      if (!segment) continue;
      if (segment.type === 'concept') { current.push(segment); continue; }
      let buf = '';
      for (const ch of String(segment.text || '')) {
        buf += ch;
        if ('。！？；!?;\n'.includes(ch)) {
          if (buf) current.push({ type: 'text', text: buf });
          buf = '';
          flush();
        }
      }
      if (buf) current.push({ type: 'text', text: buf });
    }
    flush();
    return clauses;
  }

  function renderAssistant(done) {
    if (!els.assistantBubble) return;
    const visible = sliceSegments(app.turn.segments, app.turn.revealChars);
    if (!visible.length) {
      els.assistantBubble.replaceChildren();
      return;
    }
    const clauses = splitClauses(visible);
    const frag = document.createDocumentFragment();
    clauses.forEach((clause, index) => {
      const span = document.createElement('span');
      span.className = 'clause';
      if (!done && index === clauses.length - 1) span.classList.add('is-current');
      for (const seg of clause.segments) {
        if (seg.type === 'concept' && seg.id) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'concept-token';
          if (seg.isFirstSeen) btn.classList.add('is-lit');
          if (seg.isViewed || app.viewedConcepts.has(seg.id)) btn.classList.add('is-viewed');
          if (seg.id === app.turn.activeConceptId) btn.classList.add('is-active');
          btn.dataset.id = seg.id;
          btn.textContent = seg.text || '';
          btn.addEventListener('click', () => openConcept(seg.id));
          span.appendChild(btn);
        } else {
          span.appendChild(document.createTextNode(seg.text || ''));
        }
      }
      frag.appendChild(span);
    });
    if (!done) {
      const tail = document.createElement('span');
      tail.className = 'decode-tail';
      tail.setAttribute('aria-hidden', 'true');
      tail.textContent = decodeTail(app.turn.targetText, app.turn.revealChars);
      frag.appendChild(tail);
    }
    els.assistantBubble.replaceChildren(frag);
    scrollCaptions();
  }

  function stepTyping(turnId) {
    if (app.turn.id !== turnId) { stopTyping(); return; }
    const target = app.turn.targetText;
    const total = target.length;
    if (app.turn.revealChars < total) {
      const remaining = total - app.turn.revealChars;
      const step = Math.max(1, Math.min(12, Math.ceil(remaining / 8) + (app.turn.final ? 2 : 0)));
      app.turn.revealChars = Math.min(total, app.turn.revealChars + step);
    }
    const done = app.turn.revealChars >= total && app.turn.final;
    app.turn.done = done;
    renderAssistant(done);
    if (done) stopTyping();
  }

  function startTyping(turnId) {
    stopTyping();
    app.turn.done = false;
    stepTyping(turnId);
    if (app.turn.revealChars < app.turn.targetText.length || !app.turn.final) {
      app.turn.timer = setInterval(() => stepTyping(turnId), 90);
    }
  }

  function finishAssistantReveal() {
    stopTyping();
    if (!app.turn.targetText) return;
    app.turn.revealChars = app.turn.targetText.length;
    app.turn.final = true;
    app.turn.done = true;
    renderAssistant(true);
  }

  function resetAssistant() {
    stopTyping();
    app.turn = {
      id: '', targetText: '', segments: [], concepts: [], revealChars: 0,
      final: false, done: false, timer: null, activeConceptId: ''
    };
    app.seenConcepts = new Set();
    app.viewedConcepts = new Set();
    app.conceptMeta = {};
    app.guideShown = false;
    if (els.assistantCaption) els.assistantCaption.hidden = true;
    if (els.assistantBubble) els.assistantBubble.replaceChildren();
    if (els.conceptEntry) els.conceptEntry.hidden = true;
  }

  function handleAssistantText(message) {
    if (!els.assistantCaption || !els.assistantBubble) return;
    const text = String(message.text || '');
    const turnId = message.turnId || ('turn_' + Date.now());
    const isNewTurn = turnId !== app.turn.id;
    if (isNewTurn) {
      stopTyping();
      if (els.conceptMask && !els.conceptMask.hidden) {
        els.conceptMask.hidden = true;
        app.activeSheetList = [];
        app.activeSheetId = '';
      }
      app.turn = {
        id: turnId, targetText: text, segments: [], concepts: [], revealChars: 0,
        final: false, done: false, timer: null, activeConceptId: ''
      };
      app.currentTurnId = turnId;
      els.assistantBubble.replaceChildren();
      if (els.conceptEntry) els.conceptEntry.hidden = true;
    }
    app.lastAssistantText = text;
    els.assistantCaption.hidden = false;
    const rawConcepts = Array.isArray(message.concepts) ? message.concepts.filter((item) => item && item.id) : [];
    const turnConcepts = rawConcepts.map((item) => Object.assign({}, item));
    for (const concept of turnConcepts) app.conceptMeta[concept.id] = concept;
    app.turn.concepts = turnConcepts;
    if (els.conceptEntry) {
      if (turnConcepts.length > 0) {
        els.conceptEntry.hidden = false;
        if (els.conceptEntryText) els.conceptEntryText.textContent = app.guideShown ? (turnConcepts.length + ' 个概念') : '轻点亮词看详解';
      } else {
        els.conceptEntry.hidden = true;
      }
    }
    if (turnConcepts.length > 0 && !app.guideShown) {
      if (app.guideTimer) clearTimeout(app.guideTimer);
      app.guideTimer = setTimeout(() => {
        app.guideTimer = null;
        app.guideShown = true;
        if (els.conceptEntryText && app.turn.concepts.length) els.conceptEntryText.textContent = app.turn.concepts.length + ' 个概念';
      }, 4500);
    }
    const segments = Array.isArray(message.segments) && message.segments.length
      ? message.segments
      : (text ? [{ type: 'text', text }] : []);
    app.turn.segments = segments.map((segment, index) => {
      if (!segment) return null;
      if (segment.type !== 'concept' || !segment.id) {
        return { key: 't_' + index, type: 'text', text: String(segment.text || '') };
      }
      const isFirstSeen = !app.seenConcepts.has(segment.id);
      if (isFirstSeen) app.seenConcepts.add(segment.id);
      const meta = app.conceptMeta[segment.id];
      return {
        key: 'c_' + index + '_' + segment.id,
        type: 'concept',
        id: segment.id,
        text: segment.text || (meta && meta.term) || '',
        isFirstSeen,
        isViewed: app.viewedConcepts.has(segment.id)
      };
    }).filter(Boolean);
    app.turn.targetText = text;
    app.turn.final = message.final === true;
    if (app.turn.revealChars > text.length) app.turn.revealChars = text.length;
    if (!text) {
      els.assistantBubble.replaceChildren();
      return;
    }
    startTyping(turnId);
  }

  function updateConceptEntryState() {
    if (!els.conceptEntry) return;
    const list = app.turn.concepts || [];
    if (list.length) {
      els.conceptEntry.hidden = false;
      if (els.conceptEntryText) els.conceptEntryText.textContent = app.guideShown ? (list.length + ' 个概念') : '轻点亮词看详解';
    } else {
      els.conceptEntry.hidden = true;
    }
  }

  function fillConceptSheet(concept) {
    if (!concept) return;
    app.activeSheetId = concept.id;
    app.turn.activeConceptId = concept.id;
    if (els.conceptTabs) {
      els.conceptTabs.replaceChildren();
      if (app.activeSheetList.length > 1) {
        for (const item of app.activeSheetList) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'concept-tab' + (item.id === concept.id ? ' is-current' : '');
          btn.textContent = item.term || item.matched || item.id;
          btn.addEventListener('click', () => switchConcept(item.id));
          els.conceptTabs.appendChild(btn);
        }
        els.conceptTabs.hidden = false;
      } else {
        els.conceptTabs.hidden = true;
      }
    }
    if (els.conceptCategory) els.conceptCategory.textContent = concept.category || '核心概念';
    if (els.conceptTerm) els.conceptTerm.textContent = concept.term || '';
    if (els.conceptMatched) {
      const showMatched = concept.matched && concept.matched !== concept.term;
      els.conceptMatched.hidden = !showMatched;
      els.conceptMatched.textContent = showMatched ? '文中提及「' + concept.matched + '」' : '';
    }
    if (els.conceptDefinition) els.conceptDefinition.textContent = concept.definition || '';
    if (els.conceptAnalogy && els.conceptAnalogyText) {
      els.conceptAnalogy.hidden = !concept.analogy;
      els.conceptAnalogyText.textContent = concept.analogy || '';
    }
    if (els.conceptSource) els.conceptSource.textContent = concept.sourceLabel || '示例术语库 · 已校对';
    if (els.conceptCopy) els.conceptCopy.textContent = '复制笔记';
  }

  function openConcept(id) {
    const list = (app.turn.concepts && app.turn.concepts.length)
      ? app.turn.concepts
      : Object.values(app.conceptMeta || {});
    const concept = list.find((item) => item && item.id === id) || (app.conceptMeta && app.conceptMeta[id]);
    if (!concept) return;
    app.guideShown = true;
    if (app.guideTimer) { clearTimeout(app.guideTimer); app.guideTimer = null; }
    updateConceptEntryState();
    app.activeSheetList = list;
    fillConceptSheet(concept);
    if (els.conceptMask) els.conceptMask.hidden = false;
    renderAssistant(app.turn.done);
    try { els.conceptClose?.focus({ preventScroll: true }); } catch (e) {}
  }

  function switchConcept(id) {
    const concept = app.activeSheetList.find((item) => item && item.id === id);
    if (!concept) return;
    fillConceptSheet(concept);
    renderAssistant(app.turn.done);
  }

  function closeConcept() {
    const viewedId = app.activeSheetId;
    if (viewedId) app.viewedConcepts.add(viewedId);
    if (els.conceptMask) els.conceptMask.hidden = true;
    app.turn.activeConceptId = '';
    app.activeSheetId = '';
    if (els.conceptTabs) els.conceptTabs.replaceChildren();
    if (app.turn.targetText) renderAssistant(app.turn.done);
    try { els.conceptEntry?.focus({ preventScroll: true }); } catch (e) {}
  }

  function openTurnConcepts() {
    const list = app.turn.concepts || [];
    if (!list.length) return;
    const current = app.turn.activeConceptId && list.some((item) => item.id === app.turn.activeConceptId)
      ? app.turn.activeConceptId : list[0].id;
    openConcept(current);
  }

  function conceptNote(concept) {
    return (concept.term || '') + '：' + (concept.definition || '')
      + (concept.analogy ? '\n打个比方：' + concept.analogy : '')
      + '\n来源：' + (concept.sourceLabel || '示例术语库 · 已校对');
  }

  async function copyActiveConcept() {
    const concept = app.activeSheetList.find((item) => item && item.id === app.activeSheetId);
    if (!concept) return;
    const text = conceptNote(concept);
    let ok = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch (e) {}
    if (!ok) {
      try {
        const area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        ok = document.execCommand('copy');
        area.remove();
      } catch (e) {}
    }
    if (els.conceptCopy) {
      els.conceptCopy.textContent = ok ? '已复制' : '复制失败';
      if (app.copyTimer) clearTimeout(app.copyTimer);
      app.copyTimer = setTimeout(() => {
        app.copyTimer = null;
        if (els.conceptCopy) els.conceptCopy.textContent = '复制笔记';
      }, 1600);
    }
  }

  // ---------- Infinite canvas ----------
  function initCanvas() {
    if (!els.holoCanvas || !els.canvasPane) return;
    app.ctx = els.holoCanvas.getContext('2d');
    els.holoCanvas.addEventListener('pointerdown', onPointerDown);
    els.holoCanvas.addEventListener('pointermove', onPointerMove);
    els.holoCanvas.addEventListener('pointerup', onPointerUp);
    els.holoCanvas.addEventListener('pointercancel', onPointerUp);
    els.holoCanvas.addEventListener('wheel', onWheel, { passive: false });
    els.holoCanvas.addEventListener('dblclick', () => { fitCamera(); app.cameraTouched = false; drawScene(); });
    if (typeof ResizeObserver !== 'undefined') {
      app.resizeObserver = new ResizeObserver(() => resizeCanvas());
      app.resizeObserver.observe(els.canvasPane);
    } else {
      window.addEventListener('resize', resizeCanvas);
    }
    resizeCanvas();
  }

  function resizeCanvas() {
    if (!els.holoCanvas || !els.canvasPane || !app.ctx) return;
    const rect = els.canvasPane.getBoundingClientRect();
    const cssW = Math.max(1, Math.floor(rect.width));
    const cssH = Math.max(1, Math.floor(rect.height));
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    const maxDim = Math.max(cssW, cssH);
    if (maxDim * dpr > 3072) dpr = Math.max(1, 3072 / maxDim);
    const w = Math.round(cssW * dpr), h = Math.round(cssH * dpr);
    if (els.holoCanvas.width !== w || els.holoCanvas.height !== h) {
      els.holoCanvas.width = w;
      els.holoCanvas.height = h;
    }
    app.viewW = cssW; app.viewH = cssH; app.dpr = dpr;
    if (app.visualPlan && !app.cameraTouched) fitCamera();
    else if (app.visualPlan) clampCamera();
    drawScene();
  }

  function fitCamera() {
    if (!app.visualPlan) return;
    const sidePad = Math.max(28, Math.min(60, app.viewW * 0.05));
    const hud = els.canvasPane ? els.canvasPane.querySelector('.canvas-hud-top') : null;
    const hudBottom = hud && hud.offsetHeight ? hud.offsetTop + hud.offsetHeight : 54;
    const topPad = Math.max(58, hudBottom + 14);
    const bottomPad = 62;
    const availW = Math.max(120, app.viewW - sidePad * 2);
    const availH = Math.max(120, app.viewH - topPad - bottomPad);
    const sx = availW / app.visualPlan.width;
    const sy = availH / app.visualPlan.height;
    const scale = clamp(Math.min(sx, sy), 0.3, 4.2);
    app.camera = {
      scale,
      tx: sidePad + (availW - app.visualPlan.width * scale) / 2,
      ty: topPad + (availH - app.visualPlan.height * scale) / 2
    };
    updateZoomLabel();
  }

  function clampCamera() {
    const cam = app.camera;
    const plan = app.visualPlan;
    if (!plan) return;
    cam.scale = clamp(cam.scale, 0.28, 5);
    const minX = Math.min(80, app.viewW - plan.width * cam.scale - 80);
    const maxX = Math.max(-80, app.viewW - plan.width * cam.scale + 80);
    const minY = Math.min(80, app.viewH - plan.height * cam.scale - 80);
    const maxY = Math.max(-80, app.viewH - plan.height * cam.scale + 80);
    cam.tx = clamp(cam.tx, Math.min(minX, maxX), Math.max(minX, maxX));
    cam.ty = clamp(cam.ty, Math.min(minY, maxY), Math.max(minY, maxY));
    updateZoomLabel();
  }

  function updateZoomLabel() {
    if (els.zoomLabel) els.zoomLabel.textContent = Math.round((app.camera.scale || 1) * 100) + '%';
  }

  function drawGrid(ctx) {
    const W = app.viewW, H = app.viewH, cam = app.camera;
    let step = 44 * cam.scale;
    while (step < 20) step *= 2;
    const ox = ((cam.tx % step) + step) % step;
    const oy = ((cam.ty % step) + step) % step;
    ctx.save();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(53,240,255,0.075)';
    ctx.beginPath();
    for (let x = ox; x < W; x += step) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); }
    for (let y = oy; y < H; y += step) { ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(89,227,193,0.06)';
    ctx.beginPath();
    const major = step * 4;
    const mx = ((cam.tx % major) + major) % major;
    const my = ((cam.ty % major) + major) % major;
    for (let x = mx; x < W; x += major) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); }
    for (let y = my; y < H; y += major) { ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); }
    ctx.stroke();
    ctx.restore();
  }

  function drawScene() {
    const ctx = app.ctx;
    if (!ctx || !app.viewW || !app.viewH) return;
    const dpr = app.dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, els.holoCanvas.width, els.holoCanvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawGrid(ctx);
    if (app.visualPlan && window.HoloEngine && typeof window.HoloEngine.drawPlan === 'function') {
      const cam = app.camera;
      ctx.setTransform(dpr * cam.scale, 0, 0, dpr * cam.scale, dpr * cam.tx, dpr * cam.ty);
      try { window.HoloEngine.drawPlan(ctx, app.visualPlan, app.visualElapsed, { clear: false }); } catch (e) { console.warn('draw plan failed', e); }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
  }

  function stopVisualAnimation() {
    if (app.visualRaf) cancelAnimationFrame(app.visualRaf);
    app.visualRaf = null;
    app.visualAnimating = false;
  }

  function startVisualAnimation() {
    stopVisualAnimation();
    const plan = app.visualPlan;
    if (!plan) return;
    if (reduceMotion) {
      app.visualElapsed = plan.duration;
      drawScene();
      return;
    }
    const startedAt = performance.now();
    const total = Math.max(600, Math.min(plan.duration || 900, 1400));
    const scale = total > 0 ? (plan.duration || 900) / total : 1;
    app.visualElapsed = 0;
    app.visualAnimating = true;
    const frame = (now) => {
      if (!app.visualPlan) return;
      const elapsed = now - startedAt;
      app.visualElapsed = Math.min(plan.duration, elapsed * scale);
      drawScene();
      if (elapsed < total) {
        app.visualRaf = requestAnimationFrame(frame);
      } else {
        app.visualElapsed = plan.duration;
        drawScene();
        app.visualRaf = null;
        app.visualAnimating = false;
      }
    };
    app.visualRaf = requestAnimationFrame(frame);
  }

  function showCanvasUpdated() {
    if (!els.canvasUpdated) return;
    els.canvasUpdated.hidden = false;
    if (app.updatedTimer) clearTimeout(app.updatedTimer);
    app.updatedTimer = setTimeout(() => { if (els.canvasUpdated) els.canvasUpdated.hidden = true; }, 1400);
  }

  function sweepCanvas() {
    if (!els.canvasScan || reduceMotion) return;
    els.canvasScan.classList.remove('is-sweeping');
    void els.canvasScan.offsetWidth;
    els.canvasScan.classList.add('is-sweeping');
  }

  function setExecOpen(open) {
    if (!els.execBrief || !els.execToggle) return;
    if (open && !app.executive) return;
    if (app.execCloseTimer) { clearTimeout(app.execCloseTimer); app.execCloseTimer = null; }
    els.execBrief.classList.remove('is-sliding-up');
    if (open) {
      if (els.execPeek) els.execPeek.hidden = true;
      els.execBrief.hidden = false;
      els.execToggle.setAttribute('aria-expanded', 'true');
      if (els.execChevron) els.execChevron.textContent = '收起';
      els.execBrief.classList.remove('is-open');
      void els.execBrief.offsetWidth;
      els.execBrief.classList.add('is-open');
      return;
    }
    els.execToggle.setAttribute('aria-expanded', 'false');
    if (els.execChevron) els.execChevron.textContent = '展开';
    if (els.execBrief.hidden) {
      if (els.execPeek && app.executive) els.execPeek.hidden = false;
      return;
    }
    els.execBrief.classList.remove('is-open');
    els.execBrief.classList.add('is-sliding-up');
    if (els.execPeek) els.execPeek.hidden = true;
    app.execCloseTimer = setTimeout(() => {
      app.execCloseTimer = null;
      els.execBrief.hidden = true;
      els.execBrief.classList.remove('is-sliding-up');
      if (els.execPeek && app.executive) els.execPeek.hidden = false;
    }, 420);
  }

  function clearExecutive() {
    app.executive = null;
    if (app.execAutoTimer) { clearTimeout(app.execAutoTimer); app.execAutoTimer = null; }
    if (app.execCloseTimer) { clearTimeout(app.execCloseTimer); app.execCloseTimer = null; }
    if (els.execPeek) els.execPeek.hidden = true;
    if (els.execBrief) {
      els.execBrief.hidden = true;
      els.execBrief.classList.remove('is-open', 'is-sliding-up');
    }
    if (els.execToggle) els.execToggle.setAttribute('aria-expanded', 'false');
    if (els.execChevron) els.execChevron.textContent = '展开';
    if (els.execMini) els.execMini.textContent = '';
    if (els.execRec) els.execRec.textContent = '';
    if (els.execMetrics) { els.execMetrics.replaceChildren(); els.execMetrics.hidden = true; }
    if (els.execRisksWrap) els.execRisksWrap.hidden = true;
    if (els.execActionsWrap) els.execActionsWrap.hidden = true;
    if (els.execRisks) els.execRisks.replaceChildren();
    if (els.execActions) els.execActions.replaceChildren();
    if (els.execSource) els.execSource.textContent = '';
    if (els.execBoundary) els.execBoundary.textContent = '';
  }

  async function copyExecutive() {
    if (!app.executive) return;
    const ex = app.executive;
    const lines = ['决策摘要（AI 生成）', '建议：' + ex.recommendation];
    if (Array.isArray(ex.metrics) && ex.metrics.length) {
      lines.push('关键指标：' + ex.metrics.map((m) => m.label + ' ' + m.value).join('；'));
    }
    if (Array.isArray(ex.risks) && ex.risks.length) lines.push('风险与前提：' + ex.risks.join('；'));
    if (Array.isArray(ex.actions) && ex.actions.length) lines.push('下一步：' + ex.actions.join('；'));
    if (ex.source) lines.push('依据：' + ex.source);
    if (ex.boundary) lines.push('边界：' + ex.boundary);
    const text = lines.join('\n');
    let ok = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch (e) {}
    if (!ok) {
      try {
        const area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        ok = document.execCommand('copy');
        area.remove();
      } catch (e) {}
    }
    if (els.execCopy) {
      els.execCopy.textContent = ok ? '已复制' : '复制失败';
      if (app.execCopyTimer) clearTimeout(app.execCopyTimer);
      app.execCopyTimer = setTimeout(() => {
        app.execCopyTimer = null;
        if (els.execCopy) els.execCopy.textContent = '复制摘要';
      }, 1600);
    }
  }

  function renderExecutive(exec) {
    if (!exec || !exec.recommendation) { clearExecutive(); return; }
    app.executive = exec;
    if (els.execRec) els.execRec.textContent = String(exec.recommendation);
    if (els.execMini) els.execMini.textContent = String(exec.recommendation);
    if (els.execMetrics) {
      els.execMetrics.replaceChildren();
      const metrics = Array.isArray(exec.metrics) ? exec.metrics.filter((m) => m && m.label && m.value).slice(0, 3) : [];
      if (metrics.length) {
        for (const metric of metrics) {
          const cell = document.createElement('div');
          cell.className = 'exec-metric';
          const value = document.createElement('b');
          value.textContent = String(metric.value);
          const label = document.createElement('span');
          label.textContent = String(metric.label);
          cell.append(value, label);
          els.execMetrics.appendChild(cell);
        }
        els.execMetrics.hidden = false;
      } else {
        els.execMetrics.hidden = true;
      }
    }
    if (els.execRisks && els.execRisksWrap) {
      els.execRisks.replaceChildren();
      const risks = Array.isArray(exec.risks) ? exec.risks.filter(Boolean).slice(0, 3) : [];
      if (risks.length) {
        for (const risk of risks) {
          const li = document.createElement('li');
          li.textContent = String(risk);
          els.execRisks.appendChild(li);
        }
        els.execRisksWrap.hidden = false;
      } else {
        els.execRisksWrap.hidden = true;
      }
    }
    if (els.execActions && els.execActionsWrap) {
      els.execActions.replaceChildren();
      const actions = Array.isArray(exec.actions) ? exec.actions.filter(Boolean).slice(0, 3) : [];
      if (actions.length) {
        for (const action of actions) {
          const li = document.createElement('li');
          li.textContent = String(action);
          els.execActions.appendChild(li);
        }
        els.execActionsWrap.hidden = false;
      } else {
        els.execActionsWrap.hidden = true;
      }
    }
    if (els.execSource) els.execSource.textContent = exec.source ? '依据：' + String(exec.source) : '依据：本轮对话与已授权资料';
    if (els.execBoundary) els.execBoundary.textContent = exec.boundary || '仅基于本轮对话与已授权资料，关键决策请人工确认';
    if (els.execBrief) els.execBrief.hidden = false;
    if (els.execCopy) els.execCopy.textContent = '复制摘要';
    if (!app.execUserTouched) {
      if (app.execAutoTimer) { clearTimeout(app.execAutoTimer); app.execAutoTimer = null; }
      setExecOpen(true);
      app.execAutoTimer = setTimeout(() => {
        app.execAutoTimer = null;
        if (!app.execUserTouched && els.execBrief && els.execBrief.classList.contains('is-open')) setExecOpen(false);
      }, 6200);
    } else if (els.execBrief && els.execBrief.hidden) {
      if (els.execPeek) els.execPeek.hidden = false;
    }
  }

  function formatCardTime(ts) {
    const d = new Date(Number(ts) || Date.now());
    const p = n => String(n).padStart(2, '0');
    return p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function cardText(card) {
    const status = CARD_STATUS[card.status] || CARD_STATUS.pending;
    const lines = ['【' + (CARD_TYPES[card.type] || '办理结果') + ' · ' + status.label + '】', card.title || ''];
    if (card.headline) lines.push(card.headline);
    for (const f of card.fields || []) lines.push(f.label + '：' + f.value);
    if (card.materials && card.materials.length) lines.push('办理资料：' + card.materials.join('；'));
    if (card.receiptId) lines.push('编号：' + card.receiptId);
    if (card.nextSteps && card.nextSteps.length) lines.push('下一步：' + card.nextSteps.join('；'));
    lines.push('来源：' + (card.source || '本次对话与办理记录') + ' · ' + formatCardTime(card.createdAt));
    if (card.note) lines.push('说明：' + card.note);
    return lines.join('\n');
  }

  async function copyTaskCard(card, btn) {
    const text = cardText(card);
    let ok = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch (e) {}
    if (!ok) {
      try {
        const area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        ok = document.execCommand('copy');
        area.remove();
      } catch (e) {}
    }
    if (btn) {
      btn.textContent = ok ? '已复制' : '复制失败';
      const oldTimer = app.taskCardCopyTimers.get(btn);
      if (oldTimer) clearTimeout(oldTimer);
      const timer = setTimeout(() => {
        app.taskCardCopyTimers.delete(btn);
        if (btn.isConnected) btn.textContent = '复制结果';
      }, 1600);
      app.taskCardCopyTimers.set(btn, timer);
    }
  }

  function setTaskCardsCollapsed(collapsed) {
    app.taskCardsCollapsed = !!collapsed;
    const hasCards = app.taskCards.length > 0;
    if (els.taskCards) els.taskCards.hidden = !hasCards || app.taskCardsCollapsed;
    if (els.taskCardsPeek) els.taskCardsPeek.hidden = !hasCards || !app.taskCardsCollapsed;
    if (els.taskCardsChevron) els.taskCardsChevron.textContent = app.taskCardsCollapsed ? '展开' : '收起';
  }

  function renderTaskCards() {
    if (!els.taskCards || !els.taskCardsList) return;
    const cards = app.taskCards.slice(0, 6);
    els.taskCardsList.replaceChildren();
    for (const card of cards) {
      const status = CARD_STATUS[card.status] || CARD_STATUS.pending;
      const article = document.createElement('article');
      article.className = 'task-card';
      article.dataset.status = card.status || 'pending';
      article.dataset.cardId = card.id || '';

      const head = document.createElement('div');
      head.className = 'tc-head';
      const mark = document.createElement('div');
      mark.className = 'tc-mark';
      mark.textContent = status.glyph;
      const heading = document.createElement('div');
      heading.className = 'tc-heading';
      const kicker = document.createElement('div');
      kicker.className = 'tc-kicker';
      kicker.textContent = (CARD_TYPES[card.type] || '办理结果') + ' · AI 整理';
      const title = document.createElement('h3');
      title.className = 'tc-title';
      title.textContent = card.title || (CARD_TYPES[card.type] || '办理结果');
      heading.append(kicker, title);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'tc-remove';
      remove.setAttribute('aria-label', '移除结果卡片');
      remove.textContent = '✕';
      remove.addEventListener('click', () => {
        app.taskCards = app.taskCards.filter(item => item.id !== card.id);
        renderTaskCards();
      });
      head.append(mark, heading, remove);

      const seal = document.createElement('div');
      seal.className = 'tc-seal';
      const sealGlyph = document.createElement('b');
      sealGlyph.textContent = status.glyph;
      const sealText = document.createElement('span');
      sealText.textContent = status.label;
      seal.append(sealGlyph, sealText);

      article.append(head, seal);
      if (card.headline) {
        const p = document.createElement('p');
        p.className = 'tc-headline';
        p.textContent = card.headline;
        article.appendChild(p);
      }
      if (Array.isArray(card.fields) && card.fields.length) {
        const dl = document.createElement('dl');
        dl.className = 'tc-fields';
        for (const field of card.fields) {
          const row = document.createElement('div');
          row.className = 'tc-field';
          const dt = document.createElement('dt');
          dt.textContent = field.label;
          const dd = document.createElement('dd');
          dd.textContent = field.value;
          row.append(dt, dd);
          dl.appendChild(row);
        }
        article.appendChild(dl);
      }
      if (Array.isArray(card.materials) && card.materials.length) {
        const block = document.createElement('div');
        block.className = 'tc-block';
        const h4 = document.createElement('h4');
        h4.textContent = '办理资料';
        const ul = document.createElement('ul');
        for (const item of card.materials) {
          const li = document.createElement('li');
          li.textContent = item;
          ul.appendChild(li);
        }
        block.append(h4, ul);
        article.appendChild(block);
      }
      if (Array.isArray(card.nextSteps) && card.nextSteps.length) {
        const block = document.createElement('div');
        block.className = 'tc-block';
        const h4 = document.createElement('h4');
        h4.textContent = '下一步';
        const ol = document.createElement('ol');
        for (const item of card.nextSteps) {
          const li = document.createElement('li');
          li.textContent = item;
          ol.appendChild(li);
        }
        block.append(h4, ol);
        article.appendChild(block);
      }
      if (card.receiptId) {
        const receipt = document.createElement('div');
        receipt.className = 'tc-receipt';
        receipt.textContent = '编号 · ' + card.receiptId;
        article.appendChild(receipt);
      }
      const foot = document.createElement('div');
      foot.className = 'tc-foot';
      const source = document.createElement('div');
      source.textContent = '来源：' + (card.source || '本次对话与办理记录') + ' · ' + formatCardTime(card.createdAt);
      foot.appendChild(source);
      if (card.note) {
        const note = document.createElement('div');
        note.className = 'tc-note';
        note.textContent = card.note;
        foot.appendChild(note);
      }
      const actions = document.createElement('div');
      actions.className = 'tc-actions';
      const copy = document.createElement('button');
      copy.type = 'button';
      copy.className = 'tc-copy';
      copy.textContent = '复制结果';
      copy.addEventListener('click', () => copyTaskCard(card, copy));
      actions.appendChild(copy);
      foot.appendChild(actions);
      article.appendChild(foot);
      els.taskCardsList.appendChild(article);
    }
    const count = app.taskCards.length;
    if (els.taskCardCount) els.taskCardCount.textContent = String(count);
    if (els.taskCardPeekCount) els.taskCardPeekCount.textContent = String(count);
    if (!count) {
      if (els.taskCards) els.taskCards.hidden = true;
      if (els.taskCardsPeek) els.taskCardsPeek.hidden = true;
      return;
    }
    setTaskCardsCollapsed(app.taskCardsCollapsed);
  }

  function addTaskCard(card) {
    if (!card || !card.title || !card.status) return;
    const signature = card.id || [card.type, card.status, card.title, card.headline, (card.fields || []).map(f => f.label + f.value).join('|')].join('#');
    if (app.taskCards.some(item => (item.id || '') === signature)) return;
    card.id = card.id || signature;
    app.taskCards.unshift(card);
    if (app.taskCards.length > 6) app.taskCards.length = 6;
    app.taskCardsCollapsed = false;
    renderTaskCards();
    if (els.taskCardsPeek) {
      els.taskCardsPeek.classList.remove('is-pulse');
      void els.taskCardsPeek.offsetWidth;
      els.taskCardsPeek.classList.add('is-pulse');
    }
  }

  function clearTaskCards() {
    app.taskCards = [];
    app.taskCardsCollapsed = false;
    if (els.taskCardsList) els.taskCardsList.replaceChildren();
    if (els.taskCards) els.taskCards.hidden = true;
    if (els.taskCardsPeek) els.taskCardsPeek.hidden = true;
    if (els.taskCardCount) els.taskCardCount.textContent = '0';
    if (els.taskCardPeekCount) els.taskCardPeekCount.textContent = '0';
  }

  function clearVisual() {
    stopVisualAnimation();
    app.visualPlan = null;
    app.cameraTouched = false;
    if (els.canvasEmpty) els.canvasEmpty.hidden = false;
    if (els.canvasUpdated) els.canvasUpdated.hidden = true;
    if (els.canvasCurrent) els.canvasCurrent.hidden = true;
    if (els.canvasTrail) els.canvasTrail.hidden = true;
    clearExecutive();
    drawScene();
  }

  function updateCanvasCurrent(raw) {
    if (!els.canvasCurrent) return;
    const title = raw.title || (raw.slots && raw.slots.title) || '';
    const kind = raw.kindLabel || '实时图解';
    if (els.canvasKind) els.canvasKind.textContent = kind;
    if (els.canvasTitle) els.canvasTitle.textContent = title;
    els.canvasCurrent.hidden = !(kind || title);
    const path = Array.isArray(raw.path) ? raw.path.filter(Boolean) : [];
    const isDrill = raw.action === 'drilldown' || (raw.focus && raw.focus.mode === 'drilldown');
    if (els.canvasTrail) {
      if (isDrill || path.length > 1) {
        els.canvasTrail.hidden = false;
        if (els.canvasTrailText) els.canvasTrailText.textContent = path.length ? path.join('  ›  ') : (title || '当前环节');
        if (els.visualBackBtn) els.visualBackBtn.hidden = path.length <= 1;
      } else {
        els.canvasTrail.hidden = true;
      }
    }
  }

  function buildTopicStubPlan(raw) {
    const title = String(raw.title || (raw.slots && raw.slots.title) || '新话题').slice(0, 28);
    const subtitle = String(raw.subtitle || (raw.slots && raw.slots.subtitle) || '主题已锁定，正在按对话逐步细化').slice(0, 40);
    return {
      templateId: 'topic_stub', family: 'topic', width: VISUAL_STAGE_W, height: 196, duration: 760,
      decor: [], slots: { title, subtitle },
      parts: [
        { type: 'card', x: 44, y: 44, w: 392, h: 108, r: 10, label: title, sub: subtitle, tone: 'teal', labelSize: 16, subSize: 8.5, align: 'center', index: null, t: 0, dur: 420 },
        { type: 'text', x: 44, y: 18, w: 392, h: 14, text: '主题草图 · AI 生成', size: 8, weight: 600, color: '#35f0ff', align: 'center', t: 80, dur: 300 }
      ]
    };
  }

  function applyVisualMessage(message) {
    const raw = message && message.visual;
    if (!raw || raw.kind === 'none' || raw.type === 'none') { clearVisual(); return; }
    let plan = null;
    if (raw.kind === 'topic') {
      plan = buildTopicStubPlan(raw);
    } else {
      if (!raw.template || !window.HoloEngine || typeof window.HoloEngine.buildTemplatePlan !== 'function') return;
      const slots = Object.assign({ kindLabel: raw.kindLabel || '', rich: raw.rich !== false }, raw.slots || {});
      try { plan = window.HoloEngine.buildTemplatePlan(raw.template, slots, VISUAL_STAGE_W); } catch (e) { console.warn('visual plan failed', e); return; }
    }
    if (!plan || !plan.parts || !plan.parts.length) return;
    stopVisualAnimation();
    app.visualPlan = plan;
    app.visualElapsed = 0;
    app.cameraTouched = false;
    if (els.canvasEmpty) els.canvasEmpty.hidden = true;
    updateCanvasCurrent(raw);
    renderExecutive(raw.executive || (raw.slots && raw.slots.executive));
    fitCamera();
    startVisualAnimation();
    sweepCanvas();
    showCanvasUpdated();
  }

  function zoomAt(factor, screenX, screenY) {
    if (!app.visualPlan) return;
    const cam = app.camera;
    const oldScale = cam.scale;
    const newScale = clamp(oldScale * factor, 0.28, 5);
    if (newScale === oldScale) return;
    const wx = (screenX - cam.tx) / oldScale;
    const wy = (screenY - cam.ty) / oldScale;
    cam.scale = newScale;
    cam.tx = screenX - wx * newScale;
    cam.ty = screenY - wy * newScale;
    app.cameraTouched = true;
    clampCamera();
    updateZoomLabel();
    if (!app.visualAnimating) drawScene();
  }

  function canvasPoint(e) {
    const rect = els.holoCanvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function collapseExecutiveOnCanvasUse() {
    if (app.execUserTouched) return;
    if (els.execBrief && els.execBrief.classList.contains('is-open')) setExecOpen(false);
  }

  function onPointerDown(e) {
    if (!app.visualPlan) return;
    collapseExecutiveOnCanvasUse();
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    try { els.holoCanvas.setPointerCapture(e.pointerId); } catch (err) {}
    app.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (app.pointers.size === 1) {
      app.drag = { x: e.clientX, y: e.clientY, tx: app.camera.tx, ty: app.camera.ty };
      app.pinch = null;
    } else if (app.pointers.size === 2) {
      const pts = [...app.pointers.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
      app.pinch = { dist, mid: canvasPoint({ clientX: (pts[0].x + pts[1].x) / 2, clientY: (pts[0].y + pts[1].y) / 2 }) };
      app.drag = null;
    }
  }

  function onPointerMove(e) {
    if (!app.visualPlan || !app.pointers.has(e.pointerId)) return;
    e.preventDefault();
    app.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (app.pointers.size >= 2 && app.pinch) {
      const pts = [...app.pointers.values()].slice(0, 2);
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
      const mid = canvasPoint({ clientX: (pts[0].x + pts[1].x) / 2, clientY: (pts[0].y + pts[1].y) / 2 });
      const cam = app.camera;
      const oldScale = cam.scale;
      const newScale = clamp(oldScale * (dist / app.pinch.dist), 0.28, 5);
      const wx = (app.pinch.mid.x - cam.tx) / oldScale;
      const wy = (app.pinch.mid.y - cam.ty) / oldScale;
      cam.scale = newScale;
      cam.tx = mid.x - wx * newScale;
      cam.ty = mid.y - wy * newScale;
      app.cameraTouched = true;
      app.pinch = { dist, mid };
      clampCamera();
      updateZoomLabel();
      if (!app.visualAnimating) drawScene();
    } else if (app.pointers.size === 1 && app.drag) {
      app.camera.tx = app.drag.tx + (e.clientX - app.drag.x);
      app.camera.ty = app.drag.ty + (e.clientY - app.drag.y);
      app.cameraTouched = true;
      clampCamera();
      if (!app.visualAnimating) drawScene();
    }
  }

  function onPointerUp(e) {
    app.pointers.delete(e.pointerId);
    if (app.pointers.size === 0) { app.drag = null; app.pinch = null; }
    else if (app.pointers.size === 1) {
      const p = [...app.pointers.values()][0];
      app.drag = { x: p.x, y: p.y, tx: app.camera.tx, ty: app.camera.ty };
      app.pinch = null;
    }
  }

  function onWheel(e) {
    if (!app.visualPlan) return;
    collapseExecutiveOnCanvasUse();
    e.preventDefault();
    const p = canvasPoint(e);
    const factor = e.ctrlKey ? Math.exp(-e.deltaY * 0.012) : Math.exp(-e.deltaY * 0.0015);
    zoomAt(factor, p.x, p.y);
    if (app.visualAnimating) drawScene();
  }

  function bindCanvasControls() {
    if (els.zoomInBtn) els.zoomInBtn.addEventListener('click', () => { zoomAt(1.22, app.viewW / 2, app.viewH / 2); drawScene(); });
    if (els.zoomOutBtn) els.zoomOutBtn.addEventListener('click', () => { zoomAt(1 / 1.22, app.viewW / 2, app.viewH / 2); drawScene(); });
    if (els.fitBtn) els.fitBtn.addEventListener('click', () => { fitCamera(); app.cameraTouched = false; drawScene(); });
    bindPanelResize();
  }

  const LEFT_MIN = 300;
  const LEFT_CANVAS_MIN = 360;
  const leftDefaultWidth = () => clamp(Math.round(window.innerWidth * 0.26), 340, 384);
  const leftMaxWidth = () => Math.max(LEFT_MIN, Math.min(Math.round(window.innerWidth * 0.58), window.innerWidth - LEFT_CANVAS_MIN));
  function setLeftWidth(width, { persist = false } = {}) {
    const w = Math.round(clamp(Number(width) || leftDefaultWidth(), LEFT_MIN, leftMaxWidth()));
    app.leftWidth = w;
    if (els.shell) els.shell.style.setProperty('--left-width', w + 'px');
    if (els.paneResizer) {
      els.paneResizer.setAttribute('aria-valuenow', String(w));
      els.paneResizer.setAttribute('aria-valuemin', String(LEFT_MIN));
      els.paneResizer.setAttribute('aria-valuemax', String(leftMaxWidth()));
      els.paneResizer.setAttribute('aria-valuetext', '对话栏宽度 ' + w + ' 像素');
    }
    if (persist) { try { localStorage.setItem('voiceCallLeftWidth', String(w)); } catch {} }
  }
  function setLeftCollapsed(collapsed) {
    const next = !!collapsed;
    if (next && app.leftWidth) app.lastLeftWidth = app.leftWidth;
    app.leftCollapsed = next;
    if (els.shell) els.shell.classList.toggle('left-collapsed', next);
    if (els.leftPane) {
      if (next) { els.leftPane.setAttribute('inert', ''); els.leftPane.setAttribute('aria-hidden', 'true'); }
      else { els.leftPane.removeAttribute('inert'); els.leftPane.removeAttribute('aria-hidden'); }
    }
    if (els.maxCanvasBtn) {
      els.maxCanvasBtn.setAttribute('aria-pressed', String(next));
      els.maxCanvasBtn.setAttribute('aria-label', next ? '还原分栏' : '最大化画板');
      els.maxCanvasBtn.title = next ? '还原分栏' : '最大化画板';
    }
    if (!next) setLeftWidth(app.lastLeftWidth || app.leftWidth || leftDefaultWidth());
    updateReactorPause();
    requestAnimationFrame(() => resizeCanvas());
    setTimeout(() => resizeCanvas(), 180);
    setTimeout(() => resizeCanvas(), 380);
  }
  function bindPanelResize() {
    if (els.paneResizer) {
      try {
        const saved = Number(localStorage.getItem('voiceCallLeftWidth'));
        if (Number.isFinite(saved) && saved >= LEFT_MIN) setLeftWidth(saved);
      } catch {}
      let drag = null;
      let dragRaf = null;
      let pendingWidth = null;
      const applyDragWidth = () => {
        dragRaf = null;
        if (pendingWidth != null) setLeftWidth(pendingWidth, { persist: true });
        pendingWidth = null;
      };
      els.paneResizer.addEventListener('pointerdown', (event) => {
        if (event.button !== undefined && event.button !== 0) return;
        if (app.leftCollapsed) return;
        event.preventDefault();
        try { els.paneResizer.setPointerCapture(event.pointerId); } catch {}
        drag = { id: event.pointerId, startX: event.clientX, startW: app.leftWidth || leftDefaultWidth() };
        els.paneResizer.classList.add('is-dragging');
        document.body.classList.add('resizing-pane');
      });
      els.paneResizer.addEventListener('pointermove', (event) => {
        if (!drag || event.pointerId !== drag.id) return;
        const raw = drag.startW + (event.clientX - drag.startX);
        if (raw < LEFT_MIN) {
          drag = null;
          pendingWidth = null;
          if (dragRaf) { cancelAnimationFrame(dragRaf); dragRaf = null; }
          els.paneResizer.classList.remove('is-dragging');
          document.body.classList.remove('resizing-pane');
          setLeftCollapsed(true);
          return;
        }
        pendingWidth = raw;
        if (!dragRaf) dragRaf = requestAnimationFrame(applyDragWidth);
      });
      const endDrag = (event) => {
        if (!drag || (event && event.pointerId !== drag.id)) return;
        drag = null;
        pendingWidth = null;
        if (dragRaf) { cancelAnimationFrame(dragRaf); dragRaf = null; }
        els.paneResizer.classList.remove('is-dragging');
        document.body.classList.remove('resizing-pane');
        try { els.paneResizer.releasePointerCapture(event.pointerId); } catch {}
        setLeftWidth(app.leftWidth || leftDefaultWidth(), { persist: true });
      };
      els.paneResizer.addEventListener('pointerup', endDrag);
      els.paneResizer.addEventListener('pointercancel', endDrag);
      els.paneResizer.addEventListener('dblclick', () => {
        setLeftCollapsed(false);
        setLeftWidth(leftDefaultWidth(), { persist: true });
      });
      els.paneResizer.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowLeft') { event.preventDefault(); setLeftWidth((app.leftWidth || leftDefaultWidth()) - 24, { persist: true }); }
        else if (event.key === 'ArrowRight') { event.preventDefault(); setLeftWidth((app.leftWidth || leftDefaultWidth()) + 24, { persist: true }); }
        else if (event.key === 'Home') { event.preventDefault(); setLeftWidth(LEFT_MIN, { persist: true }); }
        else if (event.key === 'End') { event.preventDefault(); setLeftCollapsed(true); }
        else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setLeftCollapsed(!app.leftCollapsed); }
      });
    }
    if (els.maxCanvasBtn) els.maxCanvasBtn.addEventListener('click', () => setLeftCollapsed(!app.leftCollapsed));
    if (els.restoreLeftBtn) els.restoreLeftBtn.addEventListener('click', () => setLeftCollapsed(false));
    window.addEventListener('resize', () => {
      if (!app.leftCollapsed) setLeftWidth(app.leftWidth || leftDefaultWidth(), { persist: true });
    });
  }

  // ---------- Listen / meeting minutes ----------
  function updateListenUi() {
    const isListen = app.callMode === 'listen';
    if (els.modeChatBtn) {
      els.modeChatBtn.classList.toggle('is-active', !isListen);
      els.modeChatBtn.setAttribute('aria-pressed', String(!isListen));
    }
    if (els.modeListenBtn) {
      els.modeListenBtn.classList.toggle('is-active', isListen);
      els.modeListenBtn.setAttribute('aria-pressed', String(isListen));
    }
    if (els.listenPanel) els.listenPanel.hidden = !isListen || !app.running;
    if (els.startBtnText && !app.running) els.startBtnText.textContent = isListen ? '开始旁听' : '拨打小詹';
    if (els.listenPauseBtn) els.listenPauseBtn.textContent = app.meetingPaused ? '继续' : '暂停';
    if (els.listenState) {
      if (app.meetingState === 'summarizing') els.listenState.textContent = '正在整理纪要…';
      else if (app.meetingState === 'summary_ready') els.listenState.textContent = '纪要已生成';
      else if (app.meetingState === 'paused' || app.meetingPaused) els.listenState.textContent = '已暂停';
      else if (app.running) els.listenState.textContent = '旁听记录中';
      else els.listenState.textContent = '准备旁听';
    }
    if (els.listenCount) els.listenCount.textContent = String(app.meetingSegmentCount || 0) + ' 段';
    if (els.listenPanel) els.listenPanel.dataset.state = (app.meetingState === 'paused' || app.meetingPaused) ? 'paused' : (app.meetingState || 'recording');
    if (els.listenFinishBtn) els.listenFinishBtn.disabled = !app.running || app.meetingState === 'summarizing';
    updateMaterialUi();
  }

  function setCallMode(mode) {
    const next = mode === 'listen' ? 'listen' : 'chat';
    if (next === app.callMode) { updateListenUi(); return; }
    app.callMode = next;
    if (app.callMode === 'chat') app.meetingPaused = false;
    updateListenUi();
    if (app.ws && app.ws.readyState === WebSocket.OPEN) sendJson({ type: 'mode_set', mode: app.callMode });
  }

  function meetingSection(title, items, ordered = false) {
    if (!Array.isArray(items) || !items.length) return null;
    const section = document.createElement('section');
    section.className = 'meeting-section';
    const h4 = document.createElement('h4');
    h4.textContent = title;
    const list = document.createElement(ordered ? 'ol' : 'ul');
    for (const item of items) {
      const li = document.createElement('li');
      li.textContent = item;
      list.appendChild(li);
    }
    section.append(h4, list);
    return section;
  }

  function renderMeetingSummary(message = {}) {
    const minutes = message.minutes || {};
    app.meetingSummary = minutes;
    app.meetingMarkdown = String(message.markdown || '');
    app.meetingState = 'summary_ready';
    if (els.meetingTopic) els.meetingTopic.textContent = minutes.topic || '会议纪要';
    if (els.meetingMeta) {
      const parts = ['AI 生成', (message.segments || app.meetingSegmentCount || 0) + ' 段发言'];
      if (message.degraded) parts.push('模型整理未完成，仅保留原话摘录');
      els.meetingMeta.textContent = parts.join(' · ');
    }
    if (els.meetingBody) {
      els.meetingBody.replaceChildren();
      if (message.degraded) {
        const p = document.createElement('div');
        p.className = 'meeting-degraded';
        p.textContent = '本次纪要未完成智能整理，仅保留旁听原话；可稍后重试或手动补充。';
        els.meetingBody.appendChild(p);
      }
      const conclusions = meetingSection('核心结论', minutes.conclusions);
      if (conclusions) els.meetingBody.appendChild(conclusions);
      const todoList = Array.isArray(minutes.todos) ? minutes.todos.map(t => {
        const meta = [t.owner, t.due].filter(Boolean).join(' · ');
        return (t.item || String(t)) + (meta ? '（' + meta + '）' : '');
      }) : [];
      const todos = meetingSection('待办事项', todoList, true);
      if (todos) els.meetingBody.appendChild(todos);
      const risks = meetingSection('风险与卡点', minutes.risks);
      if (risks) els.meetingBody.appendChild(risks);
      const metrics = meetingSection('关键数字', (minutes.metrics || []).map(m => (m.label || '指标') + '：' + m.value));
      if (metrics) els.meetingBody.appendChild(metrics);
      if (Array.isArray(minutes.quotes) && minutes.quotes.length) {
        const section = document.createElement('section');
        section.className = 'meeting-section';
        const h4 = document.createElement('h4');
        h4.textContent = '原话摘录';
        section.appendChild(h4);
        for (const q of minutes.quotes) {
          const p = document.createElement('div');
          p.className = 'meeting-quote';
          p.textContent = q;
          section.appendChild(p);
        }
        els.meetingBody.appendChild(section);
      }
      if (!els.meetingBody.childElementCount) {
        const empty = document.createElement('div');
        empty.className = 'meeting-degraded';
        empty.textContent = '本次旁听没有可整理的内容。';
        els.meetingBody.appendChild(empty);
      }
    }
    if (els.meetingPanel) els.meetingPanel.hidden = false;
    updateListenUi();
  }

  async function copyMeetingMinutes() {
    const text = app.meetingMarkdown || '';
    if (!text) return;
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); ok = true; }
    } catch {}
    if (!ok) {
      try {
        const area = document.createElement('textarea');
        area.value = text; area.setAttribute('readonly', ''); area.style.position = 'fixed'; area.style.opacity = '0';
        document.body.appendChild(area); area.select(); ok = document.execCommand('copy'); area.remove();
      } catch {}
    }
    if (els.meetingCopyBtn) {
      els.meetingCopyBtn.textContent = ok ? '已复制' : '复制失败';
      if (app.meetingCopyTimer) clearTimeout(app.meetingCopyTimer);
      app.meetingCopyTimer = setTimeout(() => { app.meetingCopyTimer = null; if (els.meetingCopyBtn) els.meetingCopyBtn.textContent = '复制纪要'; }, 1500);
    }
  }

  // ---------- Reference materials ----------
  function updateMaterialUi() {
    const count = (Array.isArray(app.materials) ? app.materials.length : 0) + (Array.isArray(app.pendingMaterials) ? app.pendingMaterials.length : 0);
    if (els.materialCount) {
      els.materialCount.hidden = !count;
      els.materialCount.textContent = String(count);
    }
  }

  function setMaterialHint(text, isError = false) {
    if (!els.materialStatus) return;
    const value = String(text || '').trim();
    els.materialStatus.textContent = value;
    els.materialStatus.hidden = !value;
    els.materialStatus.classList.toggle('is-error', !!isError);
  }

  function setMaterialTab(tab) {
    const isUrl = tab === 'url';
    if (els.materialTabFile) els.materialTabFile.classList.toggle('is-active', !isUrl);
    if (els.materialTabUrl) els.materialTabUrl.classList.toggle('is-active', isUrl);
    if (els.materialPaneFile) els.materialPaneFile.hidden = isUrl;
    if (els.materialPaneUrl) els.materialPaneUrl.hidden = !isUrl;
  }

  function openMaterialModal() {
    if (!els.materialModal) return;
    els.materialModal.hidden = false;
    setMaterialTab('file');
    setMaterialHint('');
    renderMaterials();
    if (els.materialUrlInput) els.materialUrlInput.value = '';
    if (els.materialInput) els.materialInput.value = '';
  }

  function closeMaterialModal() {
    if (els.materialModal) els.materialModal.hidden = true;
  }

  function renderMaterials() {
    updateMaterialUi();
    if (!els.materialList) return;
    els.materialList.replaceChildren();
    const uploaded = (Array.isArray(app.materials) ? app.materials : []).map(m => ({ ...m, pending: false }));
    const pending = (Array.isArray(app.pendingMaterials) ? app.pendingMaterials : []).map((m, i) => ({
      id: 'pending_' + i, name: m.name || (m.url ? '网页链接' : '待添加资料'), kind: m.type === 'url' ? 'web' : 'file',
      pages: 1, chars: 0, preview: m.url || '', pending: true
    }));
    const list = [...uploaded, ...pending];
    els.materialList.hidden = !list.length;
    for (const mat of list) {
      const chip = document.createElement('div');
      chip.className = 'material-chip' + (mat.pending ? ' is-pending' : '');
      chip.title = mat.preview || mat.name || '';
      const b = document.createElement('b');
      b.textContent = mat.kind === 'web' ? '网页' : '资料';
      const name = document.createElement('span');
      name.textContent = mat.name || '未命名资料';
      const meta = document.createElement('em');
      meta.textContent = mat.pending ? '待接通添加' : ((mat.pages || 1) + ' 段 · ' + Math.max(1, Math.round((mat.chars || 0) / 100) / 10) + 'k字');
      chip.append(b, name, meta);
      chip.addEventListener('click', () => setMaterialHint(mat.pending ? '已暂存，接通通话后自动添加。' : (mat.preview || mat.name || '').slice(0, 160)));
      els.materialList.appendChild(chip);
    }
  }

  async function submitMaterial(payload) {
    if (app.materialBusy) return;
    if (!app.session?.token) {
      const total = (app.materials?.length || 0) + (app.pendingMaterials?.length || 0);
      if (total >= 5) { setMaterialHint('最多保留 5 份资料。', true); return; }
      app.pendingMaterials.push(payload);
      renderMaterials();
      setMaterialHint((payload.name || payload.url || '资料') + ' 已暂存，接通通话后自动添加。');
      return;
    }
    if ((app.materials.length + (app.pendingMaterials?.length || 0)) >= 5) { setMaterialHint('最多保留 5 份资料，请开始新通话后再添加。', true); return; }
    app.materialBusy = true;
    if (els.materialAddBtn) els.materialAddBtn.disabled = true;
    if (els.materialUrlSend) els.materialUrlSend.disabled = true;
    setMaterialHint(payload.type === 'url' ? '正在读取网页正文…' : '正在解析资料…');
    try {
      const response = await fetch('/voice-call/context', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: app.session.token, ...payload })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || data.error || '资料读取失败');
      const mat = data.material;
      if (mat && !app.materials.some(m => m.id === mat.id)) app.materials.push(mat);
      renderMaterials();
      setMaterialHint((mat?.name || '资料') + ' 已就绪，可直接围绕它提问或画图。');
    } catch (error) {
      setMaterialHint(error?.message || '资料读取失败，请换一种格式或转成 PDF/文本。', true);
    } finally {
      app.materialBusy = false;
      if (els.materialAddBtn) els.materialAddBtn.disabled = false;
      if (els.materialUrlSend) els.materialUrlSend.disabled = false;
    }
  }

  function materialFileData(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error(file.name + ' 读取失败'));
      reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
      reader.readAsDataURL(file);
    });
  }

  async function addMaterialFiles(files) {
    const incoming = Array.from(files || []);
    if (!incoming.length) return;
    if (app.materials.length + (app.pendingMaterials?.length || 0) + incoming.length > 5) { setMaterialHint('最多保留 5 份资料。', true); return; }
    for (const file of incoming) {
      if (!file.size) { setMaterialHint(file.name + ' 是空文件。', true); continue; }
      if (file.size > 8 * 1024 * 1024) { setMaterialHint(file.name + ' 超过 8MB 上限。', true); continue; }
      try {
        const data = await materialFileData(file);
        await submitMaterial({ type: 'file', name: file.name, mime: file.type || '', data });
      } catch (error) { setMaterialHint(error?.message || '文件读取失败', true); }
    }
  }

  async function addMaterialUrl() {
    const url = String(els.materialUrlInput?.value || '').trim();
    if (!url) { setMaterialHint('请先粘贴网页链接。', true); return; }
    await submitMaterial({ type: 'url', url });
    if (els.materialUrlInput) els.materialUrlInput.value = '';
  }

  async function flushPendingMaterials() {
    if (!app.session?.token) return;
    while (app.pendingMaterials?.length && app.session?.token && !app.materialBusy) {
      const payload = app.pendingMaterials.shift();
      renderMaterials();
      await submitMaterial(payload);
    }
    renderMaterials();
  }

  // ---------- Audio & call ----------
  function startCall() {
    if (app.running) return;
    app.stopping = false;
    showError('');
    showHubLink('', '');
    if (els.hubLink) els.hubLink.hidden = true;
    if (!navigator.mediaDevices?.getUserMedia) { showError('当前浏览器不支持麦克风，请用 Safari / Chrome 打开 HTTPS 页面。'); return; }
    els.startBtn.disabled = true;
    els.startBtnText.textContent = '正在拨号…';
    resetAssistant();
    setUserCaption('', false);
    closeConcept();
    app.execUserTouched = false;
    if (app.execAutoTimer) { clearTimeout(app.execAutoTimer); app.execAutoTimer = null; }
    clearTaskCards();
    clearVisual();
    app.meetingPaused = false;
    app.meetingState = '';
    app.meetingSegmentCount = 0;
    app.meetingSummary = null;
    app.meetingMarkdown = '';
    app.materials = [];
    renderMaterials();
    setMaterialHint('');
    closeMaterialModal();
    if (els.meetingPanel) els.meetingPanel.hidden = true;
    updateListenUi();
    app.reactorStopped = false;
    updateReactorPause();
    startDialTone();
    setState('connecting', '正在连接小詹…');
    (async () => {
      try {
        const sessionResponse = await fetch('/voice-call/session', {
          method: 'POST', credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ code: codeFromUrl, client: 'web' })
        });
        const session = await sessionResponse.json().catch(() => ({}));
        if (!sessionResponse.ok) {
          const map = {
            learning_login_required: '请先登录 学习中心，再从「入口」进入。',
            learning_access_required: '语音通话面向已开通付费学习权限的学员；你也可以先报名 试听课，开通后再来使用。',
            learning_auth_unavailable: '学习中心登录校验暂时不可用，请稍后再试。',
            invalid_access_code: '访问码不对，请核对后再试。',
            access_code_required: '请先登录 学习中心。',
            rate_limited: '尝试次数较多，请稍后再试。',
            too_many_calls: '当前通话人数较多，请稍后再试。',
            voice_call_not_configured: '语音通话服务尚未开通。'
          };
          if (sessionResponse.status === 401 || sessionResponse.status === 403 || session.error === 'learning_login_required' || session.error === 'access_code_required') showHubLink('/', '去 学习中心登录');
          else if (session.error === 'learning_access_required') showHubLink('/course/enroll', '报名 试听课');
          throw new Error(map[session.error] || '无法开始通话，请稍后再试。');
        }
        app.sessionId = session.sessionId;
        app.session = session;
        const outputCtx = ensureOutputContext();
        if (outputCtx) await outputCtx.resume().catch(() => {});
        const inputCtx = new (window.AudioContext || window.webkitAudioContext)();
        await inputCtx.resume().catch(() => {});
        app.inputCtx = inputCtx;
        app.playbackBlocked = false;
        app.reconnecting = false;
        app.reconnectAttempts = 0;
        app.stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 }
        });
        connectSocket(session.wsPath, session.limits, { mode: 'new' });
      } catch (error) {
        console.error('start call failed', error);
        showError(error?.name === 'NotAllowedError' ? '需要麦克风权限才能通话，请在浏览器里允许麦克风。' : (error?.message || '无法开始通话，请稍后再试。'));
        setState('idle', '点击下方电话按钮，戴上耳机体验更自然，随时插话就能打断我。');
        els.startBtn.disabled = false;
        els.startBtnText.textContent = app.callMode === 'listen' ? '开始旁听' : '拨打小詹';
        closeMaterialModal();
        stopDialTone();
        cleanupMedia();
      }
    })();
  }

  function connectSocket(wsPath, limits, opts = {}) {
    const mode = opts.mode || 'new';
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(proto + '//' + location.host + wsPath);
    ws.binaryType = 'arraybuffer';
    app.ws = ws;
    app.running = true;
    if (limits && els.timer) els.timer.title = '最长 ' + Math.round((limits.maxCallMs || 900000) / 60000) + ' 分钟';
    ws.onopen = () => {
      const finishOpen = () => {
        if (ws.readyState !== WebSocket.OPEN || ws !== app.ws) return;
        stopDialTone();
        if (mode === 'resume') {
          finishReconnect('连接已恢复，继续说。');
          sendJson({ type: 'resume' });
          return;
        }
        if (mode === 'fresh') {
          finishReconnect('已重新连上，继续说。');
          sendJson({ type: 'start', greet: false, mode: app.callMode });
          return;
        }
        sendJson({ type: 'start', greet: app.callMode === 'chat', mode: app.callMode });
        startMicCapture();
        els.joinPanel.hidden = true;
        els.controls.hidden = false;
        startTimer();
        startHeartbeat();
        setState('ready', '正在准备语音识别…');
        els.startBtn.disabled = false;
        els.startBtnText.textContent = app.callMode === 'listen' ? '开始旁听' : '拨打小詹';
        updateListenUi();
        flushPendingMaterials();
      };
      if (mode !== 'new') { finishOpen(); return; }
      const remaining = Math.max(0, DIAL_MIN_MS - (Date.now() - (app.dialStartedAt || Date.now())));
      if (remaining > 0) setTimeout(finishOpen, remaining);
      else finishOpen();
    };
    ws.onmessage = (event) => {
      if (ws !== app.ws) return;
      app.lastPongAt = Date.now();
      if (typeof event.data === 'string') {
        try { handleEvent(JSON.parse(event.data)); } catch (error) { console.warn('bad event', error); }
      } else {
        playPcm(event.data);
      }
    };
    ws.onerror = () => {
      if (mode === 'new' && app.running) showError('连接出现波动，请稍后重试。');
    };
    ws.onclose = () => {
      if (ws !== app.ws) return;
      if (!app.running || app.stopping) return;
      if (mode === 'resume' || mode === 'fresh') {
        app.ws = null;
        scheduleReconnectRetry();
        return;
      }
      handleSocketDrop('close');
    };
  }

  function startHeartbeat() {
    stopHeartbeat();
    app.lastPongAt = Date.now();
    app.heartbeatTimer = setInterval(() => {
      if (!app.running || app.reconnecting) return;
      if (Date.now() - (app.lastPongAt || 0) > 10000) {
        handleSocketDrop('heartbeat');
        return;
      }
      sendJson({ type: 'ping', at: Date.now() });
    }, 4000);
  }
  function stopHeartbeat() { if (app.heartbeatTimer) clearInterval(app.heartbeatTimer); app.heartbeatTimer = null; }

  function finishReconnect(notice) {
    app.reconnecting = false;
    app.reconnectInFlight = false;
    app.reconnectAttempts = 0;
    app.reconnectRunner = null;
    if (app.reconnectTimer) { clearTimeout(app.reconnectTimer); app.reconnectTimer = null; }
    showError('');
    startHeartbeat();
    setState('listening', notice);
  }

  function failReconnect() {
    app.reconnecting = false;
    app.reconnectInFlight = false;
    app.reconnectRunner = null;
    if (app.reconnectTimer) { clearTimeout(app.reconnectTimer); app.reconnectTimer = null; }
    if (app.running && !app.stopping) endCall('网络连接中断，请重新开始。');
  }

  function scheduleReconnectRetry() {
    if (!app.running || app.stopping) return;
    app.reconnecting = true;
    if (app.reconnectAttempts >= RECONNECT_DELAYS.length || !app.reconnectRunner) { failReconnect(); return; }
    const delay = RECONNECT_DELAYS[Math.min(app.reconnectAttempts - 1, RECONNECT_DELAYS.length - 1)];
    if (app.reconnectTimer) clearTimeout(app.reconnectTimer);
    app.reconnectTimer = setTimeout(() => {
      app.reconnectTimer = null;
      if (app.reconnectRunner) app.reconnectRunner();
    }, delay);
  }

  async function requestFreshSession() {
    const response = await fetch('/voice-call/session', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: codeFromUrl, client: 'web' })
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401 || response.status === 403) {
      const err = new Error('session_denied');
      err.code = 'session_denied';
      err.sessionError = data.error;
      throw err;
    }
    if (!response.ok || !data.token) {
      const err = new Error(data.error || 'session_refresh_failed');
      err.code = data.error || 'session_refresh_failed';
      throw err;
    }
    return data;
  }

  function handleSocketDrop(reason) {
    if (!app.running || app.stopping || app.reconnecting) return;
    app.reconnecting = true;
    app.reconnectInFlight = false;
    app.reconnectAttempts = 0;
    app.playbackBlocked = true;
    showError('');
    stopPlayback();
    stopHeartbeat();
    setState('connecting', '网络波动，正在恢复连接…');
    if (app.reactor) app.reactor.setVolume(0);
    const old = app.ws;
    app.ws = null;
    try { old?.close(); } catch (e) {}

    const attempt = async () => {
      if (!app.running || app.stopping || !app.reconnecting) return;
      if (app.reconnectInFlight) return;
      app.reconnectInFlight = true;
      app.reconnectAttempts++;
      try {
        const info = app.session || {};
        if (!info.sessionId || !info.token) throw new Error('session_missing');
        const res = await fetch('/voice-call/resume', {
          method: 'POST', credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ sessionId: info.sessionId, token: info.token })
        });
        if (res.status === 404 || res.status === 401) {
          const fresh = await requestFreshSession();
          app.session = fresh;
          app.sessionId = fresh.sessionId;
          app.reconnectInFlight = false;
          connectSocket(fresh.wsPath, fresh.limits, { mode: 'fresh' });
          return;
        }
        if (res.status === 429) throw new Error('rate_limited');
        const data = await res.json().catch(() => ({}));
        if (res.status !== 200 || !data.token) throw new Error('resume_failed');
        app.session = data;
        app.reconnectInFlight = false;
        connectSocket(data.wsPath, data.limits, { mode: 'resume' });
      } catch (error) {
        app.reconnectInFlight = false;
        if (error && error.code === 'session_denied') {
          app.reconnecting = false;
          showHubLink('/', '去 学习中心重新登录');
          endCall('登录状态已失效，请回到 学习中心重新进入。');
          return;
        }
        if (app.running && !app.stopping && app.reconnecting && app.reconnectAttempts < RECONNECT_DELAYS.length) {
          scheduleReconnectRetry();
        } else {
          failReconnect();
        }
      }
    };
    app.reconnectRunner = attempt;
    attempt();
  }

  function sendJson(payload) {
    if (app.ws && app.ws.readyState === WebSocket.OPEN) app.ws.send(JSON.stringify(payload));
  }

  function handleEvent(message) {
    switch (message.type) {
      case 'ready':
        if (els.joinPanel && !els.joinPanel.hidden) break;
        if (app.callMode === 'listen') setState('listening', '旁听记录中');
        else setState('listening', '已经接通，直接说话就行；我说话时你可以随时插话。');
        break;
      case 'state':
        if (app.callMode === 'listen') setState(message.state || 'listening', message.hint || '旁听记录中');
        else if (message.state === 'thinking') setState('thinking', '小詹正在想，你随时可以打断。');
        else if (message.state === 'speaking') setState('speaking', '小詹在说，直接开口就能打断。');
        else if (message.state === 'listening') setState('listening', '我在听，继续说。');
        else if (message.state === 'user_speaking') setState('listening', '我在听…');
        break;
      case 'mode_changed':
        app.callMode = message.mode === 'listen' ? 'listen' : 'chat';
        if (message.state) app.meetingState = message.state;
        app.meetingPaused = message.state === 'paused';
        updateListenUi();
        break;
      case 'meeting_state':
        app.meetingState = message.state || '';
        app.meetingPaused = message.state === 'paused';
        if (Number.isFinite(Number(message.segments))) app.meetingSegmentCount = Number(message.segments);
        updateListenUi();
        if (message.state === 'summarizing') setState('thinking', '正在整理会议纪要…');
        break;
      case 'meeting_segment':
        if (Number.isFinite(Number(message.seq))) app.meetingSegmentCount = Math.max(app.meetingSegmentCount, Number(message.seq));
        updateListenUi();
        break;
      case 'meeting_summary':
        renderMeetingSummary(message);
        setState('listening', '纪要已生成');
        break;
      case 'material_ready':
        if (message.material && !app.materials.some(m => m.id === message.material.id)) {
          app.materials.push(message.material);
          renderMaterials();
        }
        break;
      case 'user_transcript_partial':
        setUserCaption(message.text || '', true);
        break;
      case 'user_transcript':
        app.currentTurnId = message.turnId || app.currentTurnId;
        setUserCaption(message.text || '', false);
        break;
      case 'assistant_text':
        handleAssistantText(message);
        break;
      case 'audio_start': {
        const wasBlocked = app.playbackBlocked;
        app.playbackBlocked = false;
        app.audioEndedTurnId = null;
        if (wasBlocked) stopPlayback();
        app.audioTurnId = message.turnId || null;
        break;
      }
      case 'audio_clear':
        app.playbackBlocked = true;
        app.audioTurnId = null;
        app.audioEndedTurnId = null;
        stopPlayback();
        break;
      case 'audio_end':
        app.audioEndedTurnId = message.turnId || app.audioTurnId;
        maybeSignalPlaybackEnded();
        break;
      case 'interrupted':
        app.playbackBlocked = true;
        app.audioTurnId = null;
        app.audioEndedTurnId = null;
        stopPlayback();
        finishAssistantReveal();
        if (app.visualPlan) {
          stopVisualAnimation();
          app.visualElapsed = app.visualPlan.duration;
          drawScene();
        }
        if (app.reactor) app.reactor.setVolume(0);
        triggerInterruptFlash();
        setState('listening', '好，你说。');
        break;
      case 'resumed':
        app.lastPongAt = Date.now();
        app.playbackBlocked = true;
        stopPlayback();
        setState('listening', '连接已恢复，继续说。');
        break;
      case 'pong':
        app.lastPongAt = Date.now();
        break;
      case 'visual_payload':
        applyVisualMessage(message);
        break;
      case 'task_card':
        addTaskCard(message.card || null);
        break;
      case 'error':
        showError(message.message || '这一步没成功，请再说一次。');
        if (app.running && !app.stopping) {
          setState('listening', '刚才那一步没成功，你可以再说一次。');
        }
        break;
      case 'ended':
        endCall(message.reason || '通话已结束');
        break;
      default:
        break;
    }
  }

  function triggerInterruptFlash() {
    if (!els.leftPane) return;
    els.leftPane.classList.remove('is-flash');
    void els.leftPane.offsetWidth;
    els.leftPane.classList.add('is-flash');
    if (app.flashTimer) clearTimeout(app.flashTimer);
    app.flashTimer = setTimeout(() => {
      app.flashTimer = null;
      els.leftPane?.classList.remove('is-flash');
    }, 560);
  }

  function startMicCapture() {
    if (app.source) return;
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
    const frameBytes = 1280;
    let offset = 0;
    while (merged.length - offset >= frameBytes) {
      const frame = merged.slice(offset, offset + frameBytes);
      if (app.ws && app.ws.readyState === WebSocket.OPEN) app.ws.send(frame.buffer);
      offset += frameBytes;
    }
    app.userBuffer = merged.slice(offset);
  }

  function playPcm(arrayBuffer) {
    if (!app.outputCtx || app.playbackBlocked) return;
    const ctx = app.outputCtx;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const view = new DataView(arrayBuffer);
    const samples = Math.floor(view.byteLength / 2);
    if (!samples) return;
    const now = ctx.currentTime || 0;
    let startAt = app.nextPlayTime || 0;
    const isFresh = !startAt || startAt < now + 0.005;
    if (isFresh) startAt = now + (startAt ? 0.16 : 0.28);
    const buffer = ctx.createBuffer(1, samples, 24000);
    const channel = buffer.getChannelData(0);
    let sum = 0;
    for (let i = 0; i < samples; i++) {
      const v = view.getInt16(i * 2, true) / 32768;
      channel[i] = v;
      sum += v * v;
    }
    if (app.reactor) {
      const rms = Math.sqrt(sum / samples);
      app.reactor.setVolume(Math.min(1, rms * 3.4));
    }
    if (isFresh) {
      const fade = Math.min(72, samples);
      for (let i = 0; i < fade; i++) channel[i] *= i / fade;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);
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
    for (const src of app.activeSources) { try { src.stop(); } catch {} }
    app.activeSources.clear();
    app.nextPlayTime = 0;
    app.playing = false;
  }

  function toggleMute() {
    app.muted = !app.muted;
    els.muteBtn.classList.toggle('active', app.muted);
    els.muteBtn.querySelector('.label').textContent = app.muted ? '已静音' : '静音';
    setState('listening', app.muted ? '已静音。点一下恢复说话。' : '已恢复，继续说。');
  }

  function interrupt() {
    app.playbackBlocked = true;
    sendJson({ type: 'interrupt' });
    stopPlayback();
    finishAssistantReveal();
    if (app.visualPlan) {
      stopVisualAnimation();
      app.visualElapsed = app.visualPlan.duration;
      drawScene();
    }
    triggerInterruptFlash();
    setState('listening', '好，你说。');
  }

  function cleanupMedia() {
    stopDialTone();
    stopPlayback();
    stopTimer();
    stopHeartbeat();
    if (app.reconnectTimer) { clearTimeout(app.reconnectTimer); app.reconnectTimer = null; }
    app.reconnectRunner = null;
    app.reconnectInFlight = false;
    try { app.processor?.disconnect(); } catch {}
    try { app.source?.disconnect(); } catch {}
    try { app.stream?.getTracks().forEach((track) => track.stop()); } catch {}
    try { app.inputCtx?.close(); } catch {}
    try { app.outputCtx?.close(); } catch {}
    app.processor = null; app.source = null; app.stream = null; app.inputCtx = null; app.outputCtx = null;
    app.dialBuffer = null;
    app.userBuffer = new Uint8Array(0);
    app.running = false;
    app.reconnecting = false;
  }

  function endCall(reason) {
    if (!app.running && !app.ws) {
      els.joinPanel.hidden = false; els.controls.hidden = true;
      return;
    }
    app.stopping = true;
    app.running = false;
    app.reconnecting = false;
    if (app.ws) app.ws.onclose = null;
    try { app.ws?.close(); } catch {}
    app.ws = null;
    stopTyping();
    cleanupMedia();
    setState('ended', reason === 'client_hangup' ? '通话已结束，想聊随时再打给我。' : (reason || '通话已结束'));
    els.controls.hidden = true;
    els.joinPanel.hidden = false;
    els.startBtn.disabled = false;
    els.startBtnText.textContent = app.callMode === 'listen' ? '开始旁听' : '再打一次';
    app.meetingPaused = false;
    closeMaterialModal();
    updateListenUi();
    setTimeout(() => { app.stopping = false; }, 300);
  }

  document.addEventListener('DOMContentLoaded', () => {
    app.reactor = new ArcReactor(els.reactorCanvas);
    if (typeof ResizeObserver !== 'undefined' && els.orb) {
      app.orbObserver = new ResizeObserver(() => app.reactor?.resize());
      app.orbObserver.observe(els.orb);
    }
    initCanvas();
    bindCanvasControls();
    if (els.materialAddBtn) els.materialAddBtn.addEventListener('click', openMaterialModal);
    if (els.materialModalClose) els.materialModalClose.addEventListener('click', closeMaterialModal);
    if (els.materialModal) els.materialModal.addEventListener('click', (event) => { if (event.target === els.materialModal) closeMaterialModal(); });
    if (els.materialTabFile) els.materialTabFile.addEventListener('click', () => { setMaterialTab('file'); setMaterialHint(''); });
    if (els.materialTabUrl) els.materialTabUrl.addEventListener('click', () => { setMaterialTab('url'); setMaterialHint(''); els.materialUrlInput?.focus(); });
    if (els.materialPickBtn) els.materialPickBtn.addEventListener('click', () => els.materialInput?.click());
    if (els.materialInput) els.materialInput.addEventListener('change', () => { addMaterialFiles(els.materialInput.files); els.materialInput.value = ''; });
    if (els.materialUrlSend) els.materialUrlSend.addEventListener('click', addMaterialUrl);
    if (els.materialUrlInput) els.materialUrlInput.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); addMaterialUrl(); } });
    if (els.materialModalCard) els.materialModalCard.addEventListener('dragover', (event) => { if (event.dataTransfer?.types?.includes('Files')) { event.preventDefault(); els.materialModalCard.classList.add('is-dragging'); } });
    if (els.materialModalCard) els.materialModalCard.addEventListener('dragleave', () => els.materialModalCard.classList.remove('is-dragging'));
    if (els.materialModalCard) els.materialModalCard.addEventListener('drop', (event) => { if (event.dataTransfer?.files?.length) { event.preventDefault(); els.materialModalCard.classList.remove('is-dragging'); setMaterialTab('file'); addMaterialFiles(event.dataTransfer.files); } });
    if (els.modeChatBtn) els.modeChatBtn.addEventListener('click', () => setCallMode('chat'));
    if (els.modeListenBtn) els.modeListenBtn.addEventListener('click', () => setCallMode('listen'));
    if (els.listenPauseBtn) els.listenPauseBtn.addEventListener('click', () => {
      if (!app.running) return;
      const action = app.meetingPaused ? 'resume' : 'pause';
      app.meetingPaused = action === 'pause';
      app.meetingState = app.meetingPaused ? 'paused' : 'recording';
      sendJson({ type: 'listen_control', action });
      updateListenUi();
    });
    function resetListenArm() {
      if (app.listenFinishArmTimer) { clearTimeout(app.listenFinishArmTimer); app.listenFinishArmTimer = null; }
      if (els.listenFinishBtn) {
        els.listenFinishBtn.dataset.armed = '';
        els.listenFinishBtn.classList.remove('is-armed');
        els.listenFinishBtn.textContent = '结束成稿';
      }
    }
    if (els.listenFinishBtn) els.listenFinishBtn.addEventListener('click', () => {
      if (!app.running || app.meetingState === 'summarizing') return;
      if (els.listenFinishBtn.dataset.armed !== '1') {
        els.listenFinishBtn.dataset.armed = '1';
        els.listenFinishBtn.classList.add('is-armed');
        els.listenFinishBtn.textContent = '再点一次结束';
        if (app.listenFinishArmTimer) clearTimeout(app.listenFinishArmTimer);
        app.listenFinishArmTimer = setTimeout(resetListenArm, 3000);
        return;
      }
      resetListenArm();
      app.meetingState = 'summarizing';
      sendJson({ type: 'listen_control', action: 'finish' });
      updateListenUi();
    });
    if (els.meetingCopyBtn) els.meetingCopyBtn.addEventListener('click', copyMeetingMinutes);
    if (els.meetingCloseBtn) els.meetingCloseBtn.addEventListener('click', () => { if (els.meetingPanel) els.meetingPanel.hidden = true; });
    if (els.startBtn) els.startBtn.addEventListener('click', startCall);
    if (els.hangupBtn) els.hangupBtn.addEventListener('click', () => { sendJson({ type: 'stop' }); endCall('client_hangup'); });
    if (els.muteBtn) els.muteBtn.addEventListener('click', toggleMute);
    if (els.interruptBtn) els.interruptBtn.addEventListener('click', interrupt);
    if (els.visualBackBtn) els.visualBackBtn.addEventListener('click', () => {
      sendJson({ type: 'visual_back' });
      showCanvasUpdated();
    });
    if (els.execToggle) els.execToggle.addEventListener('click', () => {
      if (!app.executive) return;
      app.execUserTouched = true;
      if (app.execAutoTimer) { clearTimeout(app.execAutoTimer); app.execAutoTimer = null; }
      const isOpen = !els.execBrief.hidden && els.execBrief.classList.contains('is-open');
      setExecOpen(!isOpen);
    });
    if (els.taskCardsToggle) els.taskCardsToggle.addEventListener('click', () => setTaskCardsCollapsed(true));
    if (els.taskCardsPeek) els.taskCardsPeek.addEventListener('click', () => setTaskCardsCollapsed(false));
    if (els.execPeek) els.execPeek.addEventListener('click', () => {
      if (!app.executive) return;
      app.execUserTouched = true;
      if (app.execAutoTimer) { clearTimeout(app.execAutoTimer); app.execAutoTimer = null; }
      setExecOpen(true);
    });
    if (els.execCopy) els.execCopy.addEventListener('click', copyExecutive);
    if (els.execBrief) {
      els.execBrief.addEventListener('pointerenter', () => {
        if (app.execAutoTimer) { clearTimeout(app.execAutoTimer); app.execAutoTimer = null; }
      });
      els.execBrief.addEventListener('pointerleave', () => {
        if (app.execUserTouched || !els.execBrief.classList.contains('is-open')) return;
        if (app.execAutoTimer) clearTimeout(app.execAutoTimer);
        app.execAutoTimer = setTimeout(() => {
          app.execAutoTimer = null;
          if (!app.execUserTouched && els.execBrief.classList.contains('is-open')) setExecOpen(false);
        }, 2600);
      });
    }
    if (els.conceptEntry) els.conceptEntry.addEventListener('click', openTurnConcepts);
    if (els.conceptClose) els.conceptClose.addEventListener('click', closeConcept);
    if (els.conceptCopy) els.conceptCopy.addEventListener('click', copyActiveConcept);
    if (els.conceptMask) els.conceptMask.addEventListener('click', (event) => { if (event.target === els.conceptMask) closeConcept(); });
    if (els.conceptSheet) els.conceptSheet.addEventListener('click', (event) => event.stopPropagation());
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      if (els.materialModal && !els.materialModal.hidden) { closeMaterialModal(); return; }
      if (els.conceptMask && !els.conceptMask.hidden) closeConcept();
    });
    document.addEventListener('visibilitychange', () => {
      updateReactorPause();
      if (!document.hidden && app.reactor) app.reactor.resize();
    });
    window.addEventListener('beforeunload', () => { try { sendJson({ type: 'stop' }); app.ws?.close(); } catch {} });
    updateListenUi();
  });
})();
