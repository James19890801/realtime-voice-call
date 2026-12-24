const config = require('../../config.js');
const { layoutDiagram } = require('../../utils/diagram-layout.js');
const { drawDiagram } = require('../../utils/diagram-canvas.js');
const { buildTemplatePlan } = require('../../utils/template-build.js');
const { setupCanvas, drawPlan } = require('../../utils/template-canvas.js');

const STATE_LABELS = {
  idle: '准备就绪',
  connecting: '连接中',
  ready: '准备中',
  listening: '在听你说',
  thinking: '思考中',
  speaking: '小詹在说',
  ended: '已结束'
};

const DEFAULT_HINT = '戴上耳机，点击下方按钮开始';
const FRAME_BYTES = 1280;
const DIAL_MIN_MS = 1800;
const AUDIO_JITTER_LEAD = 0.28;
const AUDIO_UNDERRUN_LEAD = 0.16;
const AUDIO_MIN_MARGIN = 0.005;
const RECONNECT_DELAYS = [300, 600, 1000, 1500, 2000, 2500, 3000, 3000, 3000, 3000, 3000, 3000];

const HOLO_SYMBOLS = ['0', '1', '◇', '◆', '#', '⟡', '⌁', '◈', '▮', '▯', '✦', '⌬'];

function holoHash(text) {
  let h = 2166136261;
  const str = String(text || '');
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function holoTail(seed, binary) {
  let h = (seed >>> 0) || 1;
  let out = '';
  for (let i = 0; i < 8; i++) {
    h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
    out += binary ? (h & 1 ? '1' : '0') : HOLO_SYMBOLS[h % HOLO_SYMBOLS.length];
  }
  return out;
}

function extractHoloNodes(text, concepts, history = []) {
  const seen = new Set();
  const nodes = [];
  const add = (label, kind) => {
    const clean = String(label || '').replace(/[「」“”"'`]/g, '').trim().slice(0, 10);
    if (!clean || clean.length < 2 || seen.has(clean)) return;
    seen.add(clean);
    nodes.push({ label: clean, kind: kind || 'concept' });
  };
  for (const c of concepts || []) add(c && (c.term || c.matched), 'concept');
  if (nodes.length < 2) {
    const parts = String(text || '').split(/[，。；;！？!?\n、,:：]+|→|->|=>|—|\|+/).map(x => x.trim());
    for (const part of parts) {
      if (nodes.length >= 4) break;
      add(part.replace(/^[0-9一二三四五六七八九十]+[.、）)]\s*/, ''), 'text');
    }
  }
  if (nodes.length < 4) {
    for (const item of history || []) {
      if (nodes.length >= 4) break;
      add(item, 'memory');
    }
  }
  if (!nodes.length) {
    [['语音', 'concept'], ['理解', 'concept'], ['执行', 'concept'], ['反馈', 'concept']].forEach(([x, k]) => add(x, k));
  }
  const lastCurrent = nodes.reduce((last, item, index) => item.kind === 'memory' ? last : index, 0);
  return nodes.slice(0, 4).map((item, index) => ({
    id: 'n_' + index,
    label: item.label,
    kind: item.kind,
    active: item.kind !== 'memory' && index === lastCurrent,
    delay: 120 + index * 120
  }));
}

function splitSegmentsClauses(segments) {
  const clauses = [];
  let current = [];
  const flush = () => {
    if (current.length) {
      clauses.push({ id: 'cl_' + clauses.length, segments: current, isCurrent: false });
      current = [];
    }
  };
  for (const seg of segments || []) {
    if (!seg) continue;
    const text = String(seg.text || '');
    if (seg.type === 'concept') {
      current.push(Object.assign({}, seg, { key: 'clg_' + clauses.length + '_' + current.length }));
      continue;
    }
    let buf = '';
    for (const ch of text) {
      buf += ch;
      if (/[。！？；!?;\n]/.test(ch)) {
        if (buf) current.push({ key: 'clt_' + clauses.length + '_' + current.length, type: 'text', text: buf });
        buf = '';
        flush();
      }
    }
    if (buf) current.push({ key: 'clt_' + clauses.length + '_' + current.length, type: 'text', text: buf });
  }
  flush();
  if (clauses.length) clauses[clauses.length - 1].isCurrent = true;
  return clauses;
}

function emptyHoloScene() {
  return {
    kind: 'none', kindLabel: '待机', title: '', source: 'model', complexity: 'none',
    nodes: [], cells: [], bars: [], layers: [], treeNodes: [],
    house: null, valueChain: null, mindMap: null, cycle: null,
    showMatrix: false, showBars: false, isSmallTalk: true
  };
}

function sanitizeHoloVisual(input) {
  if (!input || typeof input !== 'object') return null;
  const allowed = ['flow', 'matrix', 'metrics', 'concept_graph', 'plan_cards', 'tree', 'problem_tree', 'pyramid', 'architecture', 'house', 'value_chain', 'mind_map', 'cycle'];
  if (!allowed.includes(input.kind)) return null;
  const label = (v) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 10);
  const layers = (Array.isArray(input.layers) ? input.layers : []).map((layer, i) => ({
    id: 'ly_' + i,
    label: String(layer && layer.label || '').trim().slice(0, 12),
    derived: !!(layer && layer.derived),
    items: (Array.isArray(layer && layer.items) ? layer.items : []).map((item, j) => ({
      id: 'li_' + i + '_' + j,
      label: String(typeof item === 'string' ? item : (item && item.label) || '').trim().slice(0, 10),
      derived: !!(item && item.derived)
    })).filter(item => item.label.length >= 2).slice(0, 3)
  })).filter(layer => layer.label.length >= 2).slice(0, 4);
  const treeNodes = (Array.isArray(input.treeNodes) ? input.treeNodes : []).map((node, i) => ({
    id: 'tn_' + i,
    label: String(node && node.label || '').trim().slice(0, 10),
    parent: node && node.parent !== null && Number.isInteger(node.parent) ? node.parent : null,
    level: Math.max(0, Math.min(2, Number(node && node.level) || 0)),
    derived: !!(node && node.derived)
  })).filter(node => node.label.length >= 2).slice(0, 7);
  const treeRows = [];
  for (const node of treeNodes) {
    let row = treeRows.find(item => item.level === node.level);
    if (!row) { row = { level: node.level, nodes: [] }; treeRows.push(row); }
    row.nodes.push(node);
  }
  treeRows.sort((a, b) => a.level - b.level);
  const nodes = (Array.isArray(input.nodes) ? input.nodes : []).map((n, i) => ({ id: 'mn_' + i, label: label(n && n.label), kind: n && n.derived ? 'derived' : 'concept', derived: !!(n && n.derived), active: i === Math.max(0, Math.min(3, (input.nodes || []).length - 1)), delay: 110 + i * 110 })).filter(n => n.label.length >= 2).slice(0, 5);
  const cells = (Array.isArray(input.cells) ? input.cells : []).map((c, i) => ({ id: 'mc_' + i, label: label(c && c.label), derived: !!(c && c.derived), hot: i === 0, delay: 80 + i * 80 })).filter(c => c.label.length >= 2).slice(0, 4);
  const bars = (Array.isArray(input.bars) ? input.bars : []).map((b, i) => ({ id: 'mb_' + i, label: label(b && b.label), value: Math.max(8, Math.min(100, Number(b && b.value) || 50)), display: String(b && b.display || '').trim().slice(0, 14), delay: 160 + i * 120 })).filter(b => b.label.length >= 2 && b.display).slice(0, 4);
  const clean = (v, n) => String(v || '').trim().slice(0, n);
  const houseRaw = input.house && typeof input.house === 'object' ? input.house : null;
  const house = houseRaw ? {
    roof: clean(houseRaw.roof, 12),
    beam: clean(houseRaw.beam, 12),
    core: clean(houseRaw.core, 12),
    pillars: (Array.isArray(houseRaw.pillars) ? houseRaw.pillars : []).map(x => typeof x === 'string' ? clean(x, 10) : clean(x && x.label, 10)).filter(Boolean).slice(0, 4),
    foundation: (Array.isArray(houseRaw.foundation) ? houseRaw.foundation : []).map(x => typeof x === 'string' ? clean(x, 10) : clean(x && x.label, 10)).filter(Boolean).slice(0, 3)
  } : null;
  const vcRaw = input.valueChain && typeof input.valueChain === 'object' ? input.valueChain : null;
  const valueChain = vcRaw ? {
    support: (Array.isArray(vcRaw.support) ? vcRaw.support : []).map(x => clean(x, 10)).filter(Boolean).slice(0, 3),
    primary: (Array.isArray(vcRaw.primary) ? vcRaw.primary : []).map(x => clean(x, 10)).filter(Boolean).slice(0, 5),
    margin: clean(vcRaw.margin, 12) || '价值'
  } : null;
  const mmRaw = input.mindMap && typeof input.mindMap === 'object' ? input.mindMap : null;
  const mindMap = mmRaw ? {
    root: clean(mmRaw.root, 12),
    branches: (Array.isArray(mmRaw.branches) ? mmRaw.branches : []).map(b => ({
      label: clean(b && b.label, 10),
      children: (Array.isArray(b && b.children) ? b.children : []).map(x => clean(x, 10)).filter(Boolean).slice(0, 2)
    })).filter(b => b.label.length >= 2).slice(0, 5)
  } : null;
  const cyRaw = input.cycle && typeof input.cycle === 'object' ? input.cycle : null;
  const cycle = cyRaw ? {
    center: clean(cyRaw.center, 12),
    nodes: (Array.isArray(cyRaw.nodes) ? cyRaw.nodes : []).map(x => clean(x, 10)).filter(Boolean).slice(0, 6)
  } : null;
  const hasHouse = input.kind === 'house' && house && (house.roof || house.pillars.length || house.foundation.length);
  const hasValue = input.kind === 'value_chain' && valueChain && (valueChain.support.length || valueChain.primary.length);
  const hasMind = input.kind === 'mind_map' && mindMap && mindMap.root && mindMap.branches.length;
  const hasCycle = input.kind === 'cycle' && cycle && cycle.nodes.length >= 2;
  if (!nodes.length && !cells.length && !bars.length && !layers.length && !treeNodes.length && !hasHouse && !hasValue && !hasMind && !hasCycle) return null;
  return {
    kind: input.kind,
    kindLabel: String(input.kindLabel || '').trim().slice(0, 12) || '全息图谱',
    title: String(input.title || '').trim().slice(0, 24),
    source: 'model',
    glyph: String(input.glyph || '0101 0110 0011 1010').slice(0, 80),
    nodes, cells, bars, layers, treeRows, treeNodes,
    house: hasHouse ? house : null,
    valueChain: hasValue ? valueChain : null,
    mindMap: hasMind ? mindMap : null,
    cycle: hasCycle ? cycle : null,
    complexity: input.complexity || 'standard',
    showMatrix: input.kind === 'matrix' && cells.length >= 2,
    showBars: bars.length > 0,
    isSmallTalk: false
  };
}

function buildHoloScene({ userText = '', assistantText = '', concepts = [], history = [], state = 'idle' } = {}) {
  const source = String(assistantText || userText || '').trim();
  let kind = 'idle';
  let kindLabel = '待机待命';
  if (/(架构|流程|步骤|路径|阶段|闭环|链路|模块|系统|方案|实施|部署|顺序)/.test(source)) {
    kind = 'flow'; kindLabel = '方案构建';
  } else if (/(矩阵|对比|维度|评估|指标|数据|统计|数量|比例|排名|趋势|热力|分析|洞察)/.test(source)) {
    kind = 'matrix'; kindLabel = '矩阵推演';
  } else if ((concepts || []).length >= 2) {
    kind = 'network'; kindLabel = '概念图谱';
  } else if (state === 'thinking') {
    kind = 'scan'; kindLabel = '深度推演';
  } else if (assistantText) {
    kind = 'scan'; kindLabel = '语义扫描';
  } else if (userText) {
    kind = 'scan'; kindLabel = '语音接入';
  } else if (state === 'listening' || state === 'ready' || state === 'connecting') {
    kind = 'scan'; kindLabel = '语音链路';
  }
  const seed = holoHash(source + '|' + String(userText || '').slice(-40));
  const isSmallTalk = source.length < 22 && !(concepts || []).length && !/(架构|流程|步骤|路径|方案|矩阵|指标|对比|评估|分析|数据|系统|模块|计划|部署)/.test(source);
  const nodes = isSmallTalk ? [] : extractHoloNodes(source, concepts, history);
  const cells = nodes.slice(0, 4).map((node, i) => ({
    id: 'm_' + i,
    label: node.label,
    hot: node.active,
    delay: 80 + i * 70
  }));
  const metrics = [];
  const metricRe = /([A-Za-z\u4e00-\u9fa5]{2,10})[^0-9]{0,8}(\d+(?:\.\d+)?)\s*(%|倍|人|分钟|秒|小时|天|周|月|年|元|万|个)/g;
  let mm;
  while ((mm = metricRe.exec(source)) && metrics.length < 4) {
    const num = Number(mm[2]);
    if (!Number.isFinite(num)) continue;
    const unit = mm[3];
    const width = unit === '%' ? Math.max(8, Math.min(100, Math.round(num)))
      : Math.max(14, Math.min(100, Math.round(Math.log10(Math.max(1, num) + 1) * 42)));
    metrics.push({
      id: 'b_' + metrics.length,
      label: mm[1].slice(-8),
      value: width,
      display: mm[2] + unit,
      delay: 180 + metrics.length * 130
    });
  }
  const glyph = Array.from({ length: 28 }, (_, i) => (((seed >>> (i % 24)) ^ i) & 1) ? '1' : '0').join(' ');
  return {
    kind, kindLabel,
    code: 'SIG·' + (seed >>> 0).toString(16).toUpperCase().slice(0, 4),
    glyph, nodes, cells, bars: metrics,
    showMatrix: !isSmallTalk && cells.length >= 2 && (kind === 'matrix' || kind === 'network'),
    showBars: !isSmallTalk && metrics.length > 0,
    isSmallTalk
  };
}

function isHanName(name) {
  return /^[\u4e00-\u9fa5]{2,15}(?:[·・][\u4e00-\u9fa5]{1,14})?$/.test(name);
}

function isPhone(phone) {
  return /^1[3-9]\d{9}$/.test(phone);
}

function fail(message, code, handled) {
  const error = new Error(message);
  if (code) error.code = code;
  if (handled) error.handled = true;
  return error;
}

Page({
  data: {
    statusBarHeight: 24,
    navTop: 30,
    navHeight: 32,
    state: 'idle',
    stateLabel: STATE_LABELS.idle,
    hint: DEFAULT_HINT,
    orbScale: 1,
    timerText: '00:00',
    captionScrollTop: 0,
    captionPad: 140,
    userText: '',
    userPartial: false,
    assistantText: '',
    assistantSegments: [],
    assistantClauses: [],
    assistantTurnId: '',
    speakingTurnId: '',
    holoOpen: false,
    holoScene: emptyHoloScene(),
    diagramActive: false,
    diagramLabels: [],
    diagramW: 0,
    diagramH: 0,
    holoDecoding: false,
    decodeTail: '',
    holoGlitch: false,
    holoCrystals: [],
    captionExpanded: false,
    turnConcepts: [],
    showConceptGuide: false,
    activeConceptId: '',
    sheetConceptList: [],
    conceptSheetMounted: false,
    conceptSheetVisible: false,
    activeConcept: null,
    interruptedFlash: false,
    inCall: false,
    starting: false,
    ended: false,
    muted: false,
    canInterrupt: false,
    needLogin: true,
    verifying: false,
    loggedInName: '',
    nameInput: '',
    phoneInput: '',
    consent: false,
    unpaid: false,
    enrollUrl: config.enrollUrl || 'https://your-domain.example/course/enroll',
    errorText: '',
    showPermissionSheet: false,
    permissionHint: '',
    permissionSubHint: '',
    permissionAction: 'settings',
    catAnimFailed: false,
    navPaddingRight: 100
  },

  onLoad() {
    let info = {};
    let menu = null;
    try {
      info = typeof wx.getWindowInfo === 'function' ? wx.getWindowInfo() : wx.getSystemInfoSync();
      if (typeof wx.getMenuButtonBoundingClientRect === 'function') menu = wx.getMenuButtonBoundingClientRect();
    } catch (e) {}
    const windowWidth = (info && info.windowWidth) || 375;
    const navPaddingRight = menu && menu.left ? Math.max(76, Math.round(windowWidth - menu.left + 8)) : 100;
    const navTop = menu && Number.isFinite(menu.top) ? Math.round(menu.top) : (((info && info.statusBarHeight) || 20) + 10);
    const navHeight = menu && Number.isFinite(menu.height) ? Math.round(menu.height) : 32;
    const saved = wx.getStorageSync('voiceCallProfile');
    let profile = null;
    if (saved && typeof saved === 'object') {
      const name = String(saved.name || '').trim();
      const phone = String(saved.phone || '').trim();
      if (isHanName(name) && isPhone(phone)) profile = { name, phone };
    }
    this.profile = profile;
    this.setData({
      statusBarHeight: (info && info.statusBarHeight) || 20,
      navTop,
      navHeight,
      navPaddingRight,
      needLogin: !profile,
      loggedInName: profile ? profile.name : '',
      nameInput: profile ? profile.name : '',
      phoneInput: profile ? profile.phone : ''
    });
    this.ws = null;
    this.recorder = null;
    this.audioCtx = null;
    this.activeSources = [];
    this.nextPlayTime = 0;
    this.playbackBlocked = false;
    this.pending = new Uint8Array(0);
    this.timerHandle = null;
    this.startedAt = 0;
    this.muted = false;
    this.inCall = false;
    this.stopping = false;
    this.recorderActive = false;
    this.lastRecorderFrameAt = 0;
    this.recorderRestarting = false;
    this.pendingStart = false;
    this.orbScale = 1;
    this.lastEnergyTs = 0;
    this.audioTurnId = null;
    this.audioEndedTurnId = null;
    this.holoTypingTimer = null;
    this.holoCrystalTimer = null;
    this.holoGlitchTimer = null;
    this.holoCrystallizedTurn = '';
    this.holoTargetText = '';
    this.holoTargetSegments = [];
    this.holoFullClauses = [];
    this.lastCenteredClauseKey = '';
    this.lastCenteredAt = 0;
    this.holoRevealChars = 0;
    this.holoFinal = false;
    this.holoTurnId = '';
    this.holoFlip = false;
    this.lastHoloSceneJson = '';
    this.lastHoloSceneAt = 0;
    this.holoHistory = [];
    this.seenConceptIds = new Set();
    this.viewedConceptIds = new Set();
    this.conceptMeta = {};
    this.guideDone = Boolean(wx.getStorageSync('voiceConceptGuideDone'));
    this.captionPauseUntil = 0;
    this.guideTimer = null;
    this.interruptFlashTimer = null;
    this.sheetCloseTimer = null;
    this.sheetOpenTimer = null;
    this.dialing = false;
    this.dialToneSources = [];
    this.dialToneTimer = null;
    this.dialToneBuffer = null;
    this.dialStartedAt = 0;
    this.diagramStageW = Math.max(280, Math.min(360, windowWidth - 36));
    this.diagramDrawTimer = null;
    this.diagramVibrateAt = 0;
    this.captionCenterTimer = null;
    this.cancelledTurns = new Set();
    this.sessionInfo = null;
    this.reconnecting = false;
    this.reconnectAttempts = 0;
    this.reconnectTimer = null;
    this.reconnectRunner = null;
    this.reconnectInFlight = false;
    this.lastPongAt = 0;
    this.unloaded = false;
    if (typeof wx.onNetworkStatusChange === 'function' && !this.networkHandler) {
      this.networkHandler = (res) => this.onNetworkStatusChange(res);
      try { wx.onNetworkStatusChange(this.networkHandler); } catch (e) {}
    }
    if (typeof wx.setInnerAudioOption === 'function') {
      try { wx.setInnerAudioOption({ obeyMuteSwitch: false, speakerOn: true }); } catch (e) {}
    }
    this.initRecorder();
  },

  onShow() {
    if (this.audioCtx && typeof this.audioCtx.resume === 'function') {
      try { this.audioCtx.resume(); } catch (e) {}
    }
    if (this.inCall && !this.stopping && !this.unloaded) {
      if (!this.muted && (!this.recorderActive || (this.lastRecorderFrameAt && Date.now() - this.lastRecorderFrameAt > 2500))) {
        this.restartRecorder('foreground');
      }
      if (this.reconnecting) {
        if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
        if (this.reconnectRunner) this.reconnectRunner();
      } else if (!this.ws) {
        this.handleSocketDrop('foreground_missing');
      } else {
        this.probeConnection('foreground_timeout');
      }
    }
    this.inspectMicPermission().then((info) => {
      if (info.status !== 'authorized') return;
      const patch = {};
      if (this.data.showPermissionSheet) {
        patch.showPermissionSheet = false;
        patch.permissionHint = '';
        patch.permissionSubHint = '';
      }
      if (Object.keys(patch).length) this.setData(patch);
      if (this.pendingStart && !this.data.inCall && !this.data.starting && this.profile) {
        this.pendingStart = false;
        this.startCall();
      }
    }).catch(() => {});
  },

  onUnload() {
    this.unloaded = true;
    if (this.networkHandler && typeof wx.offNetworkStatusChange === 'function') {
      try { wx.offNetworkStatusChange(this.networkHandler); } catch (e) {}
    }
    this.networkHandler = null;
    this.cleanup();
  },

  tapFeedback(type) {
    try { wx.vibrateShort({ type: type || 'light' }); } catch (e) {}
  },

  onCatAnimError() {
    this.setData({ catAnimFailed: true });
  },

  onNameInput(event) {
    this.setData({ nameInput: event.detail.value, errorText: '' });
  },

  onPhoneInput(event) {
    this.setData({ phoneInput: event.detail.value, errorText: '' });
  },

  toggleConsent() {
    this.setData({ consent: !this.data.consent, errorText: '' });
  },

  switchAccount() {
    if (this.data.inCall) return;
    this.tapFeedback();
    this.profile = null;
    this.seenConceptIds = new Set();
    this.viewedConceptIds = new Set();
    this.conceptMeta = {};
    this.clearMicroTimers();
    wx.removeStorageSync('voiceCallProfile');
    wx.removeStorageSync('voiceCallDeviceToken');
    this.pendingStart = false;
    this.setData({
      needLogin: true,
      loggedInName: '',
      nameInput: '',
      phoneInput: '',
      consent: false,
      unpaid: false,
      errorText: '',
      userText: '',
      userPartial: false,
      assistantText: '',
      assistantSegments: [],
      assistantTurnId: '',
      speakingTurnId: '',
      turnConcepts: [],
      showConceptGuide: false,
      activeConceptId: '',
      sheetConceptList: [],
      conceptSheetMounted: false,
      conceptSheetVisible: false,
      activeConcept: null,
      interruptedFlash: false,
      timerText: '00:00',
      showPermissionSheet: false,
      permissionHint: '',
      permissionSubHint: ''
    });
    this.setCallState('idle', DEFAULT_HINT);
  },

  setCallState(state, hint) {
    const next = {
      state,
      stateLabel: STATE_LABELS[state] || state,
      canInterrupt: state === 'ready' || state === 'listening' || state === 'thinking' || state === 'speaking'
    };
    if (hint) next.hint = hint;
    if (state === 'idle' || state === 'ended' || state === 'connecting') {
      next.orbScale = 1;
      this.orbScale = 1;
    }
    this.setData(next, () => {
      this.refreshHoloOpen();
    });
  },

  fmtTime(ms) {
    const sec = Math.max(0, Math.floor(ms / 1000));
    return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0');
  },

  startTimer() {
    this.stopTimer();
    this.startedAt = Date.now();
    this.lastTimerText = '00:00';
    this.setData({ timerText: '00:00' });
    this.timerHandle = setInterval(() => {
      const next = this.fmtTime(Date.now() - this.startedAt);
      if (next === this.lastTimerText) return;
      this.lastTimerText = next;
      this.setData({ timerText: next });
    }, 500);
  },

  stopTimer() {
    if (this.timerHandle) clearInterval(this.timerHandle);
    this.timerHandle = null;
  },

  getProfileFromForm() {
    if (this.profile) return this.profile;
    const name = String(this.data.nameInput || '').trim();
    const phone = String(this.data.phoneInput || '').trim();
    if (!isHanName(name)) throw fail('请填写 2–30 字中文全名。', 'invalid_name');
    if (!isPhone(phone)) throw fail('请填写 11 位有效手机号。', 'invalid_phone');
    if (!this.data.consent) throw fail('请先勾选同意保存姓名和手机号。', 'consent_required');
    return { name, phone };
  },

  postJson(path, data, timeoutMs) {
    return new Promise((resolve, reject) => {
      wx.request({
        url: config.apiBase + path,
        method: 'POST',
        header: { 'content-type': 'application/json' },
        data,
        timeout: timeoutMs || 15000,
        success: resolve,
        fail: () => reject(fail('网络连接失败，请检查网络后再试。', 'network'))
      });
    });
  },

  async loginAndVerify() {
    if (this.data.verifying) return;
    this.tapFeedback();
    let profile;
    try {
      profile = this.getProfileFromForm();
    } catch (error) {
      this.setData({ errorText: error.message });
      return;
    }
    this.setData({ verifying: true, errorText: '' });
    try {
      const res = await this.postJson('/verify', {
        client: 'miniprogram', name: profile.name, phone: profile.phone, consent: true
      });
      if (res.statusCode === 200 && res.data && res.data.ok) {
        this.profile = profile;
        wx.setStorageSync('voiceCallProfile', profile);
        this.setData({ verifying: false, needLogin: false, loggedInName: profile.name, unpaid: false, errorText: '' });
        this.setCallState('idle', DEFAULT_HINT);
        return;
      }
      const err = (res.data && res.data.error) || '';
      if (err === 'learning_access_required') {
        this.profile = profile;
        wx.setStorageSync('voiceCallProfile', profile);
        this.setData({ verifying: false, needLogin: false, loggedInName: profile.name, unpaid: true, errorText: '' });
        return;
      }
      this.profile = null;
      wx.removeStorageSync('voiceCallProfile');
      const map = {
        learning_login_failed: '姓名和手机号不匹配，请核对后重试。',
        invalid_name: '请填写 2–30 字中文全名。',
        invalid_phone: '请填写 11 位有效手机号。',
        consent_required: '请先勾选同意保存姓名和手机号。',
        learning_auth_unavailable: '学习中心校验暂时不可用，请稍后再试。',
        rate_limited: '操作次数较多，请稍后再试。',
        voice_call_not_configured: '语音服务尚未开通。'
      };
      this.setData({
        verifying: false,
        errorText: (res.data && res.data.message) || map[err] || '登录失败，请核对姓名和手机号。'
      });
    } catch (error) {
      this.setData({ verifying: false, errorText: error.message || '网络连接失败，请稍后再试。' });
    }
  },

  async retryVerify() {
    if (this.data.verifying || !this.profile) return;
    this.tapFeedback();
    this.setData({ verifying: true, errorText: '' });
    try {
      const res = await this.postJson('/verify', {
        client: 'miniprogram', name: this.profile.name, phone: this.profile.phone, consent: true
      });
      if (res.statusCode === 200 && res.data && res.data.ok) {
        this.setData({ verifying: false, unpaid: false, errorText: '' });
        this.setCallState('idle', DEFAULT_HINT);
        return;
      }
      const err = (res.data && res.data.error) || '';
      if (err === 'learning_access_required') {
        this.setData({ verifying: false, errorText: '还没有查到付费学习权限，报名开通后再试。' });
        return;
      }
      this.setData({
        verifying: false,
        errorText: (res.data && res.data.message) || '验证失败，请稍后再试。'
      });
    } catch (error) {
      this.setData({ verifying: false, errorText: error.message || '网络连接失败，请稍后再试。' });
    }
  },

  async requestSession(profile) {
    const res = await this.postJson('/session', {
      client: 'miniprogram', name: profile.name, phone: profile.phone, consent: true
    }, 12000);
    if (res.statusCode === 200 && res.data && res.data.token) return res.data;
    const err = (res.data && res.data.error) || '';
    const serverMessage = res.data && typeof res.data.message === 'string' ? res.data.message : '';
    if (err === 'learning_access_required') {
      this.setData({ unpaid: true, errorText: '' });
      throw fail('unpaid', err, true);
    }
    if (err === 'learning_login_failed' || err === 'invalid_name' || err === 'invalid_phone' || err === 'consent_required') {
      this.profile = null;
      wx.removeStorageSync('voiceCallProfile');
      this.setData({
        needLogin: true,
        loggedInName: '',
        unpaid: false,
        errorText: serverMessage || '登录信息已失效，请重新登录。'
      });
      throw fail(serverMessage || 'login_failed', err, true);
    }
    const map = {
      learning_auth_unavailable: '学习中心校验暂时不可用，请稍后再试。',
      miniprogram_not_configured: '小程序语音服务尚未开通。',
      voice_call_not_configured: '语音通话服务尚未开通。',
      rate_limited: '操作次数较多，请稍后再试。',
      too_many_calls: '当前通话人数较多，请稍后再试。'
    };
    throw fail(serverMessage || map[err] || '无法开始通话，请稍后再试。', err);
  },

  ensurePrivacy() {
    return new Promise((resolve, reject) => {
      const runRequire = () => {
        if (typeof wx.requirePrivacyAuthorize !== 'function') { resolve(); return; }
        wx.requirePrivacyAuthorize({
          success: () => resolve(),
          fail: () => reject(fail('请先同意《用户隐私保护指引》，再开始语音通话。', 'privacy_denied'))
        });
      };
      if (typeof wx.getPrivacySetting === 'function') {
        wx.getPrivacySetting({
          success: (res) => {
            if (!res || !res.needAuthorization) { resolve(); return; }
            runRequire();
          },
          fail: () => runRequire()
        });
      } else {
        runRequire();
      }
    });
  },

  inspectMicPermission() {
    return new Promise((resolve) => {
      let appMic = 'unknown';
      if (typeof wx.getAppAuthorizeSetting === 'function') {
        try {
          const setting = wx.getAppAuthorizeSetting() || {};
          appMic = setting.microphoneAuthorized || 'unknown';
        } catch (e) {}
      }
      if (appMic === 'denied' || appMic === false || appMic === 'false') {
        resolve({ status: 'system_denied', appMic, mpRecord: undefined });
        return;
      }
      if (typeof wx.getSetting !== 'function') {
        resolve({ status: 'not_determined', appMic, mpRecord: undefined });
        return;
      }
      wx.getSetting({
        success: (res) => {
          const auth = (res && res.authSetting) || {};
          const mpRecord = auth['scope.record'];
          if (mpRecord === true) resolve({ status: 'authorized', appMic, mpRecord });
          else if (mpRecord === false) resolve({ status: 'mp_denied', appMic, mpRecord });
          else resolve({ status: 'not_determined', appMic, mpRecord });
        },
        fail: () => resolve({ status: 'not_determined', appMic, mpRecord: undefined })
      });
    });
  },

  showMicSheet(reason, err) {
    const message = String((err && err.errMsg) || (err && err.message) || '');
    let hint = '开启麦克风权限后即可开始与小詹通话。';
    let sub = '';
    let action = 'settings';
    if (/not declared in the privacy agreement|privacy agreement/i.test(message) || reason === 'privacy') {
      hint = '需要先完成微信隐私授权，请重新点击并在提示中同意。';
      action = 'privacy';
    } else if (reason === 'system_denied') {
      hint = '请允许微信使用麦克风，开启后回到这里会自动继续。';
      sub = '点下方按钮前往手机系统设置。';
      action = 'system';
    } else if (reason === 'mp_denied') {
      hint = '请在设置中允许「与小詹对话」使用麦克风。';
      sub = '如果设置页里没有麦克风选项，请到手机系统设置中允许微信使用麦克风。';
      action = 'settings';
    } else if (reason === 'auth_failed') {
      hint = '需要允许麦克风才能开始通话。';
      sub = '如果权限已打开仍提示，请检查手机系统设置中微信的麦克风权限。';
      action = 'settings';
    }
    this.setData({
      showPermissionSheet: true,
      permissionHint: hint,
      permissionSubHint: sub,
      permissionAction: action
    });
  },

  openSystemSetting() {
    if (typeof wx.openAppAuthorizeSetting === 'function') {
      wx.openAppAuthorizeSetting({
        fail: () => wx.showToast({ title: '请到手机设置中允许微信使用麦克风', icon: 'none' })
      });
      return;
    }
    wx.showToast({ title: '请到手机设置中允许微信使用麦克风', icon: 'none' });
  },

  retryPrivacyPermission() {
    this.setData({ showPermissionSheet: false, permissionHint: '', permissionSubHint: '' });
    if (this.pendingStart && this.profile && !this.data.inCall && !this.data.starting) {
      this.pendingStart = false;
      this.startCall();
    } else {
      this.pendingStart = false;
    }
  },

  async ensureRecordPermission() {
    const info = await this.inspectMicPermission();
    if (info.status === 'authorized') return;
    if (info.status === 'system_denied') {
      this.pendingStart = true;
      this.showMicSheet('system_denied');
      throw fail('', 'mic_denied', true);
    }
    if (info.status === 'mp_denied') {
      this.pendingStart = true;
      this.showMicSheet('mp_denied');
      throw fail('', 'mic_denied', true);
    }
    try {
      await new Promise((resolve, reject) => {
        wx.authorize({
          scope: 'scope.record',
          success: resolve,
          fail: (err) => reject(err || { errMsg: 'authorize:fail' })
        });
      });
    } catch (err) {
      const after = await this.inspectMicPermission();
      if (after.status === 'authorized') return;
      this.pendingStart = true;
      const message = String((err && err.errMsg) || '');
      if (/not declared in the privacy agreement/i.test(message)) {
        this.showMicSheet('privacy', err);
        throw fail('', 'privacy_denied', true);
      }
      const reason = after.status === 'system_denied' ? 'system_denied'
        : after.status === 'mp_denied' ? 'mp_denied' : 'auth_failed';
      this.showMicSheet(reason, err);
      throw fail('', 'mic_denied', true);
    }
  },

  onOpenSetting(event) {
    const authSetting = (event && event.detail && event.detail.authSetting) || {};
    if (authSetting['scope.record'] === true) {
      this.setData({ showPermissionSheet: false, permissionHint: '', permissionSubHint: '' });
      if (this.pendingStart && !this.data.inCall && !this.data.starting && this.profile) {
        this.pendingStart = false;
        this.startCall();
      }
      return;
    }
    this.inspectMicPermission().then((info) => {
      if (info.status === 'authorized') {
        this.setData({ showPermissionSheet: false, permissionHint: '', permissionSubHint: '' });
        if (this.pendingStart && !this.data.inCall && !this.data.starting && this.profile) {
          this.pendingStart = false;
          this.startCall();
        }
      } else {
        const reason = info.status === 'system_denied' ? 'system_denied' : 'mp_denied';
        this.showMicSheet(reason);
      }
    }).catch(() => {});
  },

  dismissPermissionSheet() {
    this.pendingStart = false;
    this.setData({ showPermissionSheet: false, permissionHint: '', permissionSubHint: '' });
  },

  noop() {},

  copyEnrollLink() {
    this.tapFeedback();
    wx.setClipboardData({
      data: this.data.enrollUrl,
      success: () => wx.showToast({ title: '报名链接已复制', icon: 'none' })
    });
  },

  ensureAudioContext() {
    if (!this.audioCtx) {
      try { this.audioCtx = wx.createWebAudioContext(); } catch (e) { this.audioCtx = null; }
    }
    if (this.audioCtx && typeof this.audioCtx.resume === 'function') {
      try { this.audioCtx.resume(); } catch (e) {}
    }
    return this.audioCtx;
  },

  startDialTone() {
    this.stopDialTone();
    const ctx = this.ensureAudioContext();
    if (!ctx || typeof ctx.createBuffer !== 'function') return;
    try {
      if (!this.dialToneBuffer) {
        const sampleRate = 24000;
        const durationMs = 520;
        const samples = Math.floor(sampleRate * durationMs / 1000);
        const buffer = ctx.createBuffer(1, samples, sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < samples; i++) {
          const t = i / sampleRate;
          const env = Math.min(1, i / (sampleRate * 0.018), (samples - i) / (sampleRate * 0.05));
          const tone = Math.sin(2 * Math.PI * 440 * t) * 0.5 + Math.sin(2 * Math.PI * 480 * t) * 0.5;
          data[i] = tone * 0.28 * Math.max(0, env);
        }
        this.dialToneBuffer = buffer;
      }
      this.dialing = true;
      this.dialStartedAt = Date.now();
      const schedule = () => {
        if (!this.dialing || !this.audioCtx) return;
        try {
          const source = this.audioCtx.createBufferSource();
          source.buffer = this.dialToneBuffer;
          source.connect(this.audioCtx.destination);
          const startAt = (this.audioCtx.currentTime || 0) + 0.02;
          source.start(startAt);
          this.dialToneSources.push(source);
          source.onended = () => {
            this.dialToneSources = this.dialToneSources.filter(item => item !== source);
          };
        } catch (e) {}
        this.dialToneTimer = setTimeout(schedule, 1500);
      };
      schedule();
    } catch (e) {
      this.dialing = false;
    }
  },

  stopDialTone() {
    this.dialing = false;
    if (this.dialToneTimer) {
      clearTimeout(this.dialToneTimer);
      this.dialToneTimer = null;
    }
    for (const source of this.dialToneSources || []) {
      try { source.stop(); } catch (e) {}
    }
    this.dialToneSources = [];
  },

  async startCall() {
    if (this.data.starting || this.data.inCall) return;
    if (!this.profile) {
      this.setData({ needLogin: true, errorText: '' });
      return;
    }
    this.tapFeedback();
    this.muted = false;
    this.startSocketDropped = false;
    this.ensureAudioContext();
    this.seenConceptIds = new Set();
    this.viewedConceptIds = new Set();
    this.conceptMeta = {};
    this.clearMicroTimers();
    this.cancelledTurns = new Set();
    this.playbackBlocked = false;
    this.resetHolo();
    this.captionPauseUntil = 0;
    this.lastTimerText = '00:00';
    this.setData({
      starting: true, ended: false, muted: false, errorText: '',
      userText: '', userPartial: false, assistantText: '', assistantSegments: [],
      assistantTurnId: '', speakingTurnId: '', holoOpen: false, holoDecoding: false, decodeTail: '', assistantClauses: [],
      holoScene: emptyHoloScene(), diagramActive: false, diagramLabels: [], diagramW: 0, diagramH: 0, turnConcepts: [], showConceptGuide: false,
      activeConceptId: '', sheetConceptList: [], conceptSheetMounted: false,
      conceptSheetVisible: false, activeConcept: null, interruptedFlash: false,
      timerText: '00:00', showPermissionSheet: false, permissionHint: '', permissionSubHint: ''
    });
    this.setCallState('connecting', '正在连接小詹…');
    try {
      if (config.privacyCheck !== false) await this.ensurePrivacy();
      await this.ensureRecordPermission();
      this.ensureAudioContext();
      this.startDialTone();
      let session = null;
      let connectError = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          this.startSocketDropped = false;
          if (!session) session = await this.requestSession(this.profile);
          this.ensureAudioContext();
          await this.openSocket(session);
          connectError = null;
          break;
        } catch (error) {
          connectError = error;
          try { if (this.ws) this.ws.close({ code: 1000, reason: 'connect_retry' }); } catch (e) {}
          this.ws = null;
          const code = String((error && error.code) || '');
          const retryable = ['socket', 'timeout', 'network', 'resume_failed'].includes(code) || /timeout|network|socket/i.test(code);
          if (!retryable || attempt >= 2) break;
          this.setCallState('connecting', '网络波动，正在重试连接…');
          await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
        }
      }
      if (connectError) throw connectError;
      const remainingDial = Math.max(0, DIAL_MIN_MS - (Date.now() - (this.dialStartedAt || Date.now())));
      if (remainingDial > 0) await new Promise(resolve => setTimeout(resolve, remainingDial));
      if (this.unloaded) { this.cleanupMedia(); return; }
      if (this.startSocketDropped) {
        throw fail('连接已断开，请重试。', 'socket');
      }
      if (!this.ws) {
        throw fail('连接已断开，请重试。', 'socket');
      }
      this.stopDialTone();
      this.startRecorder();
      this.sendJson({ type: 'start', greet: true });
      this.startTimer();
      this.inCall = true;
      this.muted = false;
      this.startHeartbeat();
      this.setData({ inCall: true, starting: false, muted: false });
      this.setCallState('ready', '正在准备语音识别…');
      wx.setKeepScreenOn({ keepScreenOn: true });
    } catch (error) {
      if (!error.handled) {
        this.setData({ errorText: error.message || '无法开始通话，请稍后再试。' });
      }
      this.setData({ starting: false });
      this.setCallState('idle', DEFAULT_HINT);
      this.cleanupMedia();
    }
  },

  openSocket(session) {
    this.sessionInfo = session;
    return new Promise((resolve, reject) => {
      const wsBase = config.apiBase.replace(/^https:/, 'wss:').replace(/^http:/, 'ws:').replace(/\/$/, '');
      const task = wx.connectSocket({
        url: wsBase + '/ws?token=' + encodeURIComponent(session.token),
        tcpNoDelay: true,
        success: () => {},
        fail: () => reject(fail('无法连接语音服务，请检查网络。', 'socket'))
      });
      let opened = false;
      const timeout = setTimeout(() => { if (!opened) { try { task.close({ code: 1000, reason: 'connect_timeout' }); } catch (e) {} reject(fail('连接超时，请稍后再试。', 'timeout')); } }, 9000);
      task.onOpen(() => {
        opened = true;
        this.ws = task;
        this.sessionInfo = session;
        this.lastPongAt = Date.now();
        clearTimeout(timeout);
        resolve();
      });
      task.onMessage((res) => {
        if (this.ws !== task) return;
        if (typeof res.data === 'string') {
          try { this.handleEvent(JSON.parse(res.data)); } catch (e) { console.warn('bad event', e); }
        } else {
          this.playPcm(res.data);
        }
      });
      task.onError(() => {
        clearTimeout(timeout);
        if (!opened) { reject(fail('语音服务连接失败，请稍后再试。', 'socket')); return; }
        if (this.ws !== task) return;
        if (this.data.starting && !this.inCall) this.startSocketDropped = true;
        else if (this.inCall && !this.stopping) this.handleSocketDrop('error');
      });
      task.onClose(() => {
        clearTimeout(timeout);
        if (!opened) { reject(fail('语音服务连接已关闭。', 'socket')); return; }
        if (this.ws !== task) return;
        if (this.data.starting && !this.inCall) this.startSocketDropped = true;
        else if (this.inCall && !this.stopping) this.handleSocketDrop('close');
      });
    });
  },

  probeConnection(reason) {
    if (!this.inCall || this.stopping || this.unloaded || this.reconnecting) return;
    if (!this.ws) { this.handleSocketDrop(reason || 'probe_missing'); return; }
    const pingAt = Date.now();
    this.sendJson({ type: 'ping', at: pingAt });
    setTimeout(() => {
      if (this.inCall && !this.stopping && !this.reconnecting && !this.unloaded && (this.lastPongAt || 0) < pingAt) {
        this.handleSocketDrop(reason || 'probe_timeout');
      }
    }, 2600);
  },

  onNetworkStatusChange(res) {
    if (!this.inCall || this.stopping || this.unloaded) return;
    if (res && res.isConnected) {
      if (this.reconnecting) {
        if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
        if (this.reconnectRunner) this.reconnectRunner();
      } else if (!this.ws) {
        this.handleSocketDrop('network_back');
      } else {
        this.probeConnection('network_back_timeout');
      }
    } else if (!this.reconnecting) {
      this.setCallState('connecting', '网络波动，正在恢复连接…');
    }
  },

  finishReconnect(notice) {
    this.reconnecting = false;
    this.reconnectAttempts = 0;
    this.reconnectInFlight = false;
    this.reconnectRunner = null;
    if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
    this.startHeartbeat();
    this.setCallState('listening', notice);
  },

  handleSocketDrop(reason) {
    if (this.reconnecting || !this.inCall || this.stopping || this.unloaded) return;
    this.reconnecting = true;
    this.reconnectAttempts = 0;
    this.reconnectInFlight = false;
    const oldWs = this.ws;
    this.ws = null;
    if (oldWs) { try { oldWs.close({ code: 1000, reason: 'reconnecting' }); } catch (e) {} }
    this.stopPlayback();
    this.setCallState('connecting', '网络波动，正在恢复连接…');
    this.setData({ speakingTurnId: '' });
    const attempt = async () => {
      if (!this.reconnecting || !this.inCall || this.stopping || this.unloaded) return;
      if (this.reconnectInFlight) return;
      this.reconnectInFlight = true;
      this.reconnectAttempts++;
      const info = this.sessionInfo || {};
      try {
        let sessionData = null;
        if (info.sessionId && info.token) {
          const res = await this.postJson('/resume', { sessionId: info.sessionId, token: info.token }, 5000);
          if (res.statusCode === 200 && res.data && res.data.token) {
            sessionData = res.data;
          } else if (res.statusCode === 404 || res.statusCode === 401) {
            if (!this.profile) throw new Error('session_expired');
            const fresh = await this.requestSession(this.profile);
            await this.openSocket(fresh);
            if (!this.inCall || this.stopping || this.unloaded) return;
            this.finishReconnect('已重新连上，继续说。');
            this.sendJson({ type: 'start', greet: false });
            return;
          } else if (res.statusCode === 429) {
            throw new Error('rate_limited');
          } else {
            throw new Error('resume_failed');
          }
        } else if (this.profile) {
          sessionData = await this.requestSession(this.profile);
        } else {
          throw new Error('session_missing');
        }
        if (!sessionData || !sessionData.token) throw new Error('resume_missing');
        await this.openSocket(sessionData);
        if (!this.inCall || this.stopping || this.unloaded) return;
        this.finishReconnect('连接已恢复，继续说。');
        this.sendJson({ type: 'resume' });
      } catch (e) {
        this.reconnectInFlight = false;
        if (this.reconnecting && this.inCall && !this.stopping && !this.unloaded && this.reconnectAttempts < RECONNECT_DELAYS.length) {
          const delay = RECONNECT_DELAYS[Math.min(this.reconnectAttempts - 1, RECONNECT_DELAYS.length - 1)];
          if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
          this.reconnectTimer = setTimeout(() => { this.reconnectTimer = null; attempt(); }, delay);
          return;
        }
        this.reconnecting = false;
        this.reconnectInFlight = false;
        this.reconnectRunner = null;
        if (this.inCall && !this.stopping) this.endCall('网络连接中断，请重新开始。');
      }
    };
    this.reconnectRunner = attempt;
    attempt();
  },

  startHeartbeat() {
    this.stopHeartbeat();
    this.lastPongAt = Date.now();
    this.heartbeatTimer = setInterval(() => {
      if (!this.inCall || this.stopping || this.unloaded || this.reconnecting) return;
      if (Date.now() - (this.lastPongAt || 0) > 10000) {
        this.handleSocketDrop('heartbeat');
        return;
      }
      this.sendJson({ type: 'ping', at: Date.now() });
      if (!this.muted) {
        if (!this.recorderActive) {
          try { this.startRecorder(); } catch (e) {}
        } else if (this.lastRecorderFrameAt && Date.now() - this.lastRecorderFrameAt > 3500) {
          this.restartRecorder('watchdog');
        }
      }
    }, 4000);
  },

  restartRecorder(reason) {
    if (!this.inCall || this.muted || this.reconnecting || this.stopping || this.unloaded) return;
    if (this.recorderRestarting) return;
    this.recorderRestarting = true;
    this.lastRecorderFrameAt = Date.now();
    console.warn('restart recorder', reason || 'watchdog');
    try {
      if (this.recorder && this.recorderActive) this.recorder.stop();
      else this.startRecorder();
    } catch (e) {
      try { this.startRecorder(); } catch (err) {}
    }
    setTimeout(() => { this.recorderRestarting = false; }, 900);
  },

  stopHeartbeat() {
    if (this.heartbeatTimer) { clearInterval(this.heartbeatTimer); this.heartbeatTimer = null; }
  },

  initRecorder() {
    try {
      const recorder = wx.getRecorderManager();
      this.recorder = recorder;
      recorder.onFrameRecorded((res) => {
        if (!this.inCall) return;
        this.lastRecorderFrameAt = Date.now();
        if (this.muted || this.reconnecting || !res || !res.frameBuffer) return;
        this.updateOrbEnergy(res.frameBuffer);
        this.appendAndSend(new Uint8Array(res.frameBuffer));
      });
      recorder.onStop(() => {
        if (!this.inCall || !this.recorderActive) return;
        setTimeout(() => {
          if (this.inCall && this.recorderActive) {
            try { this.startRecorder(); } catch (e) {}
          }
        }, 150);
      });
      recorder.onError((err) => {
        const message = String((err && err.errMsg) || '');
        console.warn('recorder error', message);
        if (this.inCall) {
          this.setData({ errorText: '麦克风录音异常，请重新开始通话。' });
          this.endCall('recorder_error');
        }
      });
    } catch (e) {
      this.recorder = null;
    }
  },

  startRecorder() {
    if (!this.recorder) this.initRecorder();
    if (!this.recorder) throw fail('录音组件不可用，请重启应用后再试。', 'recorder');
    this.recorderActive = true;
    this.lastRecorderFrameAt = Date.now();
    this.recorder.start({
      duration: 600000,
      sampleRate: 16000,
      numberOfChannels: 1,
      format: 'PCM',
      frameSize: 2
    });
  },

  updateOrbEnergy(arrayBuffer) {
    if (this.data.holoOpen) return;
    const now = Date.now();
    if (now - (this.lastEnergyTs || 0) < 80) return;
    this.lastEnergyTs = now;
    try {
      const view = new DataView(arrayBuffer);
      const samples = Math.floor(view.byteLength / 2);
      if (!samples) return;
      const step = Math.max(1, Math.floor(samples / 64));
      let sum = 0;
      let count = 0;
      for (let i = 0; i < samples; i += step) {
        const v = view.getInt16(i * 2, true) / 32768;
        sum += v * v;
        count++;
      }
      const rms = Math.sqrt(sum / Math.max(1, count));
      const scale = Math.min(1.04, 1 + rms * 0.18);
      if (Math.abs(scale - (this.orbScale || 1)) >= 0.012) {
        this.orbScale = scale;
        this.setData({ orbScale: Number(scale.toFixed(3)) });
      }
    } catch (e) {}
  },

  sendJson(payload) {
    if (this.ws) {
      try { this.ws.send({ data: JSON.stringify(payload) }); } catch (e) {}
    }
  },

  handleEvent(message) {
    switch (message.type) {
      case 'pong':
        this.lastPongAt = Date.now();
        break;
      case 'resumed':
        this.lastPongAt = Date.now();
        this.pendingAssistantMessage = null;
        if (this.applyAssistantTimer) { clearTimeout(this.applyAssistantTimer); this.applyAssistantTimer = null; }
        this.stopPlayback();
        this.setCallState('listening', '连接已恢复，继续说。');
        break;
      case 'ready':
        if (this.data.starting || this.data.state === 'speaking' || this.data.state === 'thinking') break;
        this.setCallState('listening', '已经接通，直接说话就行；我说话时你可以随时插话。');
        break;
      case 'state':
        if (message.state === 'thinking') this.setCallState('thinking', '小詹正在想，你随时可以打断。');
        else if (message.state === 'speaking') this.setCallState('speaking', '小詹在说，直接开口就能打断。');
        else if (message.state === 'listening') this.setCallState('listening', '我在听，继续说。');
        else if (message.state === 'user_speaking') this.setCallState('listening', '我在听…');
        break;
      case 'user_transcript_partial':
        this.setTranscript('userText', message.text || '', true);
        break;
      case 'user_transcript':
        this.setTranscript('userText', message.text || '', false);
        break;
      case 'assistant_text':
        this.applyAssistantMessage(message);
        break;
      case 'audio_start': {
        const wasBlocked = this.playbackBlocked;
        this.playbackBlocked = false;
        const prevEnded = !!this.audioEndedTurnId;
        const nowTime = this.audioCtx ? (this.audioCtx.currentTime || 0) : 0;
        const bufferedTail = (this.nextPlayTime || 0) - nowTime;
        this.audioEndedTurnId = null;
        if (wasBlocked || !prevEnded || bufferedTail <= 0.02 || bufferedTail > 0.9) {
          this.stopPlayback();
        }
        this.audioTurnId = message.turnId || null;
        if (message.turnId && message.turnId !== this.data.speakingTurnId) {
          this.setData({ speakingTurnId: message.turnId });
        }
        break;
      }
      case 'audio_end':
        this.audioEndedTurnId = message.turnId || this.audioTurnId;
        this.maybeSignalPlaybackEnded();
        break;
      case 'audio_clear':
        this.playbackBlocked = true;
        this.audioTurnId = null;
        this.audioEndedTurnId = null;
        this.stopPlayback();
        if (this.data.speakingTurnId) this.setData({ speakingTurnId: '' });
        break;
      case 'interrupted': {
        this.playbackBlocked = true;
        const cancelled = message.turnId || this.data.speakingTurnId || this.data.assistantTurnId;
        if (cancelled) this.cancelledTurns.add(cancelled);
        if (this.applyAssistantTimer) { clearTimeout(this.applyAssistantTimer); this.applyAssistantTimer = null; }
        this.pendingAssistantMessage = null;
        this.stopHoloTyping();
        this.cancelTemplateAnimation();
        this.audioTurnId = null;
        this.audioEndedTurnId = null;
        this.stopPlayback();
        if (this.data.speakingTurnId) this.setData({ speakingTurnId: '' });
        this.flashInterrupted();
        this.setCallState('listening', '好，你说。');
        break;
      }
      case 'visual_payload':
        this.applyModelVisual(message.turnId || '', message.visual);
        break;
      case 'error':
        if (message.message) {
          wx.showToast({ title: message.message.slice(0, 14), icon: 'none' });
        }
        break;
      case 'ended':
        this.endCall(message.reason || '通话已结束');
        break;
      default:
        break;
    }
  },

  clearMicroTimers() {
    if (this.guideTimer) { clearTimeout(this.guideTimer); this.guideTimer = null; }
    if (this.interruptFlashTimer) { clearTimeout(this.interruptFlashTimer); this.interruptFlashTimer = null; }
    if (this.sheetCloseTimer) { clearTimeout(this.sheetCloseTimer); this.sheetCloseTimer = null; }
    if (this.sheetOpenTimer) { clearTimeout(this.sheetOpenTimer); this.sheetOpenTimer = null; }
  },

  flashInterrupted() {
    if (this.interruptFlashTimer) clearTimeout(this.interruptFlashTimer);
    this.setData({ interruptedFlash: true });
    this.interruptFlashTimer = setTimeout(() => {
      this.interruptFlashTimer = null;
      if (!this.unloaded) this.setData({ interruptedFlash: false });
    }, 320);
    try { wx.vibrateShort({ type: 'light' }); } catch (e) {}
  },

  scrollCaptionNext() {
    if (Date.now() < (this.captionPauseUntil || 0)) return null;
    return this.data.captionScrollTop === 99999 ? 100000 : 99999;
  },

  stopHoloTyping() {
    if (this.holoTypingTimer) {
      clearInterval(this.holoTypingTimer);
      this.holoTypingTimer = null;
    }
  },

  applyModelVisual(turnId, raw) {
    if (turnId && this.cancelledTurns && this.cancelledTurns.has(turnId)) return;
    if (!raw || raw.kind === 'none' || raw.type === 'none') {
      if (raw && raw.clear === true) {
        this.lastMeaningfulScene = null;
        this.lastHoloSceneJson = '';
        this.currentTemplatePlan = null;
        this.cancelTemplateAnimation();
        if (this.diagramDrawTimer) { clearTimeout(this.diagramDrawTimer); this.diagramDrawTimer = null; }
        this.setData({ holoScene: emptyHoloScene(), diagramActive: false, diagramLabels: [], diagramW: 0, diagramH: 0 });
      }
      return;
    }
    if (raw.template && raw.slots) {
      let plan = null;
      try { plan = buildTemplatePlan(raw.template, Object.assign({ kindLabel: raw.kindLabel || '', rich: raw.rich !== false }, raw.slots || {}), this.diagramStageW || 339); } catch (e) { console.warn('template plan failed', raw.template, e); return; }
      if (!plan || !plan.parts || !plan.parts.length) return;
      const nextKey = raw.template + '|' + JSON.stringify(raw.slots);
      if (this.data.diagramActive && nextKey === this.lastHoloSceneJson) return;
      const prevKind = this.data.holoScene && this.data.holoScene.kind;
      const shouldVibrate = !this.data.diagramActive || prevKind !== raw.kind;
      const now = Date.now();
      this.lastMeaningfulScene = raw;
      this.lastHoloSceneJson = nextKey;
      this.currentTemplatePlan = plan;
      this.setData({
        holoScene: raw,
        diagramActive: true,
        diagramW: plan.width,
        diagramH: plan.height,
        diagramLabels: [],
        captionExpanded: false
      }, () => {
        this.refreshHoloOpen();
        this.animateTemplatePlan(plan, 0, false);
        setTimeout(() => this.centerActiveCaption(), 340);
        if (shouldVibrate && now - (this.diagramVibrateAt || 0) > 1500) {
          this.diagramVibrateAt = now;
          try { wx.vibrateShort({ type: 'light' }); } catch (e) {}
        }
      });
      return;
    }
    this.currentTemplatePlan = null;
    this.cancelTemplateAnimation();
    const scene = sanitizeHoloVisual(raw);
    if (!scene) return;
    const nextJson = JSON.stringify(scene);
    if (this.data.diagramActive && nextJson === this.lastHoloSceneJson) return;
    const layout = layoutDiagram(scene, this.diagramStageW || 339);
    if (!layout || !layout.height) return;
    const prevKind = this.data.holoScene && this.data.holoScene.kind;
    const shouldVibrate = !this.data.diagramActive || prevKind !== scene.kind;
    const now = Date.now();
    this.lastMeaningfulScene = scene;
    this.lastHoloSceneJson = nextJson;
    this.setData({
      holoScene: scene,
      diagramActive: true,
      diagramW: layout.width,
      diagramH: layout.height,
      diagramLabels: layout.labels || [],
      captionExpanded: false
    }, () => {
      this.refreshHoloOpen();
      this.drawHoloDiagram(scene, layout);
      setTimeout(() => this.centerActiveCaption(), 340);
      if (shouldVibrate && now - (this.diagramVibrateAt || 0) > 1500) {
        this.diagramVibrateAt = now;
        try { wx.vibrateShort({ type: 'light' }); } catch (e) {}
      }
    });
  },

  cancelTemplateAnimation() {
    this.templateAnimSeq = (this.templateAnimSeq || 0) + 1;
    if (this.templateAnimTimer) { clearTimeout(this.templateAnimTimer); this.templateAnimTimer = null; }
    if (this.templateAnimCancel) {
      try { this.templateAnimCancel(); } catch (e) {}
      this.templateAnimCancel = null;
    }
    return this.templateAnimSeq;
  },

  animateTemplatePlan(plan, attempt = 0, replay = false) {
    const seq = this.cancelTemplateAnimation();
    if (replay) this.templateAnimSeq = seq;
    if (this.unloaded || !plan) return;
    this.templateAnimTimer = setTimeout(() => {
      this.templateAnimTimer = null;
      if (this.unloaded || !this.data.diagramActive || this.templateAnimSeq !== seq) return;
      try {
        const query = wx.createSelectorQuery().in(this);
        query.select('#holoDiagramCanvas').fields({ node: true, size: true }).exec((res) => {
          if (this.unloaded || !this.data.diagramActive || this.templateAnimSeq !== seq) return;
          const canvas = res && res[0] && res[0].node;
          if (!canvas) {
            if (attempt < 4) this.animateTemplatePlan(plan, attempt + 1, true);
            return;
          }
          let dpr = 2;
          try { const win = wx.getWindowInfo ? wx.getWindowInfo() : {}; dpr = win.pixelRatio || 2; } catch (e) {}
          const ctx = setupCanvas(canvas, plan, dpr);
          if (!ctx) {
            if (attempt < 3) this.animateTemplatePlan(plan, attempt + 1, true);
            return;
          }
          const startedAt = Date.now();
          let lastDrawAt = 0;
          let rafId = null;
          this.templateAnimCancel = () => {
            if (rafId && canvas.cancelAnimationFrame) { try { canvas.cancelAnimationFrame(rafId); } catch (e) {} }
            else if (rafId) clearTimeout(rafId);
          };
          const frame = () => {
            rafId = null;
            if (this.unloaded || !this.data.diagramActive || this.templateAnimSeq !== seq) return;
            const nowTs = Date.now();
            const elapsed = nowTs - startedAt;
            const isFinalFrame = elapsed >= plan.duration;
            if (!lastDrawAt || isFinalFrame || nowTs - lastDrawAt >= 32) {
              lastDrawAt = nowTs;
              drawPlan(ctx, plan, Math.min(elapsed, plan.duration));
            }
            if (!isFinalFrame) {
              if (canvas.requestAnimationFrame) rafId = canvas.requestAnimationFrame(frame);
              else rafId = setTimeout(frame, 34);
            }
          };
          frame();
        });
      } catch (e) {
        if (attempt < 2) this.animateTemplatePlan(plan, attempt + 1, true);
      }
    }, attempt ? 120 * attempt : 64);
  },

  drawHoloDiagram(scene, layout, attempt = 0) {
    if (this.diagramDrawTimer) clearTimeout(this.diagramDrawTimer);
    const seq = (this.diagramDrawSeq = (this.diagramDrawSeq || 0) + 1);
    this.diagramDrawTimer = setTimeout(() => {
      this.diagramDrawTimer = null;
      if (this.unloaded || !this.data.diagramActive || this.diagramDrawSeq !== seq) return;
      try {
        const query = wx.createSelectorQuery().in(this);
        query.select('#holoDiagramCanvas').fields({ node: true, size: true }).exec((res) => {
          if (this.unloaded || !this.data.diagramActive || this.diagramDrawSeq !== seq) return;
          const canvas = res && res[0] && res[0].node;
          if (!canvas) {
            if (attempt < 4) this.drawHoloDiagram(scene, layout, attempt + 1);
            return;
          }
          let dpr = 2;
          try { const win = wx.getWindowInfo ? wx.getWindowInfo() : {}; dpr = win.pixelRatio || 2; } catch (e) {}
          const ok = drawDiagram(canvas, layout, dpr);
          if (!ok && attempt < 2) this.drawHoloDiagram(scene, layout, attempt + 1);
        });
      } catch (e) {
        if (attempt < 2) this.drawHoloDiagram(scene, layout, attempt + 1);
      }
    }, attempt ? 120 * attempt : 70);
  },

  resetHolo() {
    this.stopHoloTyping();
    this.currentTemplatePlan = null;
    this.cancelTemplateAnimation();
    this.diagramDrawSeq = (this.diagramDrawSeq || 0) + 1;
    if (this.diagramDrawTimer) { clearTimeout(this.diagramDrawTimer); this.diagramDrawTimer = null; }
    if (this.captionCenterTimer) { clearTimeout(this.captionCenterTimer); this.captionCenterTimer = null; }
    if (this.holoCrystalTimer) { clearTimeout(this.holoCrystalTimer); this.holoCrystalTimer = null; }
    if (this.holoGlitchTimer) { clearTimeout(this.holoGlitchTimer); this.holoGlitchTimer = null; }
    this.holoCrystallizedTurn = '';
    this.holoTargetText = '';
    this.holoTargetSegments = [];
    this.holoFullClauses = [];
    this.lastCenteredClauseKey = '';
    this.lastCenteredAt = 0;
    this.holoRevealChars = 0;
    this.holoFinal = false;
    this.holoTurnId = '';
    this.holoFlip = false;
    this.lastHoloSceneJson = '';
    this.lastHoloSceneAt = 0;
    this.holoHistory = [];
    this.lastHoloScrollAt = 0;
    if (!this.unloaded) {
      this.setData({
        holoOpen: false,
        holoDecoding: false,
        decodeTail: '',
        holoGlitch: false,
        holoCrystals: [],
        holoScene: emptyHoloScene(),
        diagramActive: false,
        diagramLabels: [],
        diagramW: 0,
        diagramH: 0,
        captionExpanded: false
      });
    }
  },

  refreshHoloOpen() {
    const open = !!(this.inCall || this.data.inCall) && (
      !!this.holoTargetText || !!this.data.assistantText || !!this.data.userText || !!this.data.diagramActive ||
      this.data.state === 'speaking' || this.data.state === 'thinking'
    );
    if (!!this.data.holoOpen !== open) this.setData({ holoOpen: open });
  },

  refreshHoloScene(force = false) {
    const now = Date.now();
    if (!force && now - (this.lastHoloSceneAt || 0) < 180) return;
    this.lastHoloSceneAt = now;
    let scene = buildHoloScene({
      userText: this.data.userText || '',
      assistantText: this.holoTargetText || this.data.assistantText || '',
      concepts: this.data.turnConcepts || [],
      history: this.holoHistory || [],
      state: this.data.state || 'idle'
    });
    if (this.data.state === 'thinking' && !this.holoTargetText && !scene.nodes.length && this.lastMeaningfulScene) {
      scene = Object.assign({}, this.lastMeaningfulScene, { kindLabel: '深度推演 · 继承上一视图', inherited: true });
    }
    if (scene.nodes && scene.nodes.length) this.lastMeaningfulScene = scene;
    const serialized = JSON.stringify(scene);
    if (serialized === this.lastHoloSceneJson) return;
    this.lastHoloSceneJson = serialized;
    this.setData({ holoScene: scene });
  },

  sliceHoloSegments(segments, limit) {
    let left = limit;
    const out = [];
    for (const segment of segments || []) {
      if (left <= 0) break;
      const text = String((segment && segment.text) || '');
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
  },

  startHoloTyping() {
    const total = (this.holoTargetText || '').length;
    if (!total) {
      this.stopHoloTyping();
      this.setData({ assistantText: '', assistantSegments: [], assistantClauses: [], holoDecoding: false, decodeTail: '' });
      return;
    }
    if (this.holoRevealChars > total) this.holoRevealChars = total;
    if (!this.holoTypingTimer) {
      this.holoTypingTimer = setInterval(() => this.stepHoloTyping(), 160);
      this.stepHoloTyping();
    }
  },

  stepHoloTyping() {
    const target = this.holoTargetText || '';
    const total = target.length;
    if (this.holoRevealChars < total) {
      const remaining = total - this.holoRevealChars;
      const step = Math.max(1, Math.min(8, Math.ceil(remaining / 10) + (this.holoFinal ? 2 : 0)));
      this.holoRevealChars = Math.min(total, this.holoRevealChars + step);
    }
    const done = this.holoRevealChars >= total;
    const visibleSegments = this.sliceHoloSegments(this.holoTargetSegments, this.holoRevealChars);
    const visibleClauses = splitSegmentsClauses(visibleSegments);
    const fullClauses = this.holoFullClauses || splitSegmentsClauses(this.holoTargetSegments || []);
    const clauseLength = (clause) => (clause.segments || []).reduce((sum, seg) => sum + String(seg.text || '').length, 0);
    let offset = 0;
    const futureClauses = [];
    for (const clause of fullClauses) {
      const len = clauseLength(clause);
      if (offset >= this.holoRevealChars) {
        futureClauses.push(Object.assign({}, clause, {
          id: 'future_' + clause.id,
          isCurrent: false,
          isFuture: true,
          segments: (clause.segments || []).map((seg) => Object.assign({}, seg, {
            key: 'f_' + seg.key,
            isFirstSeen: false,
            sparkDelayMs: 0
          }))
        }));
      }
      offset += len;
    }
    const clauses = visibleClauses.concat(futureClauses);
    if (futureClauses.length && clauses.length) {
      for (const clause of clauses) if (!clause.isFuture) clause.isCurrent = false;
      const lastVisibleIndex = visibleClauses.length - 1;
      if (lastVisibleIndex >= 0) clauses[lastVisibleIndex].isCurrent = true;
    }
    const clauseKey = visibleClauses.length + ':' + clauses.length + ':' + (done ? 1 : 0);
    const next = {
      assistantText: target.slice(0, this.holoRevealChars),
      assistantClauses: clauses,
      holoDecoding: !done,
      decodeTail: done ? '' : holoTail(holoHash(target) + this.holoRevealChars * 131, !(this.holoFlip = !this.holoFlip))
    };
    this.setData(next, () => {
      const nowTs = Date.now();
      if (done || clauseKey !== this.lastCenteredClauseKey || nowTs - (this.lastCenteredAt || 0) >= 500) {
        this.lastCenteredClauseKey = clauseKey;
        this.lastCenteredAt = nowTs;
        this.centerActiveCaption();
      }
    });
    if (done) this.stopHoloTyping();
  },

  triggerHoloCrystals(turnId) {
    if (!turnId || this.holoCrystallizedTurn === turnId) return;
    this.holoCrystallizedTurn = turnId;
    const labels = [];
    for (const c of (this.data.turnConcepts || [])) labels.push(c && (c.term || c.matched));
    for (const n of ((this.data.holoScene && this.data.holoScene.nodes) || [])) labels.push(n && n.label);
    const unique = [];
    for (const label of labels) {
      const clean = String(label || '').trim().slice(0, 8);
      if (clean.length >= 2 && !unique.includes(clean)) unique.push(clean);
      if (unique.length >= 3) break;
    }
    if (!unique.length) return;
    if (this.holoCrystalTimer) clearTimeout(this.holoCrystalTimer);
    if (this.holoGlitchTimer) clearTimeout(this.holoGlitchTimer);
    this.setData({
      holoCrystals: unique.map((label, index) => ({ id: turnId + '_' + index, label, delay: index * 140 })),
      holoGlitch: true
    });
    this.holoGlitchTimer = setTimeout(() => {
      this.holoGlitchTimer = null;
      if (!this.unloaded) this.setData({ holoGlitch: false });
    }, 180);
    this.holoCrystalTimer = setTimeout(() => {
      this.holoCrystalTimer = null;
      if (!this.unloaded) this.setData({ holoCrystals: [] });
    }, 980);
  },

  applyAssistantMessage(message) {
    if (message && message.turnId && this.cancelledTurns && this.cancelledTurns.has(message.turnId)) return;
    const isFinal = !!(message && message.final === true);
    const now = Date.now();
    if (!isFinal && now - (this.lastApplyAssistantAt || 0) < 160) {
      this.pendingAssistantMessage = message;
      if (!this.applyAssistantTimer) {
        this.applyAssistantTimer = setTimeout(() => {
          this.applyAssistantTimer = null;
          const pending = this.pendingAssistantMessage;
          this.pendingAssistantMessage = null;
          if (pending && !this.unloaded) this.applyAssistantMessage(pending);
        }, 160);
      }
      return;
    }
    if (isFinal && this.applyAssistantTimer) {
      clearTimeout(this.applyAssistantTimer);
      this.applyAssistantTimer = null;
      this.pendingAssistantMessage = null;
    }
    this.lastApplyAssistantAt = now;
    const text = (message && message.text) || '';
    const rawConcepts = Array.isArray(message && message.concepts) ? message.concepts : [];
    const turnConcepts = rawConcepts.filter((item) => item && item.id).map((item) => Object.assign({}, item));
    const meta = {};
    for (const concept of turnConcepts) meta[concept.id] = concept;
    this.conceptMeta = Object.assign(this.conceptMeta || {}, meta);
    const segments = Array.isArray(message && message.segments) && message.segments.length
      ? message.segments
      : (text ? [{ type: 'text', text }] : []);
    const seen = this.seenConceptIds || (this.seenConceptIds = new Set());
    const viewed = this.viewedConceptIds || (this.viewedConceptIds = new Set());
    let firstLight = false;
    let order = 0;
    const rendered = segments.map((segment, index) => {
      if (!segment) return { key: 'empty_' + index, type: 'text', text: '' };
      if (segment.type !== 'concept' || !segment.id) {
        return { key: 't_' + index, type: 'text', text: segment.text || '' };
      }
      const isFirstSeen = !seen.has(segment.id);
      if (isFirstSeen) { seen.add(segment.id); firstLight = true; }
      const sparkDelayMs = 180 + (order++) * 120;
      return {
        key: 'c_' + index + '_' + segment.id,
        type: 'concept',
        id: segment.id,
        text: segment.text || (meta[segment.id] && meta[segment.id].term) || '',
        isFirstSeen,
        isViewed: viewed.has(segment.id),
        sparkDelayMs
      };
    });
    const showGuide = firstLight && !this.guideDone;
    const turnId = message.turnId || ('turn_' + Date.now());
    if (this.holoTurnId !== turnId) {
      for (const c of (this.data.turnConcepts || [])) {
        const term = c && (c.term || c.matched);
        if (term && !(this.holoHistory || []).includes(term)) {
          this.holoHistory = (this.holoHistory || []).concat(term).slice(-6);
        }
      }
      this.stopHoloTyping();
      this.holoTurnId = turnId;
      this.holoRevealChars = 0;
      this.holoTargetText = '';
      this.holoTargetSegments = [];
      this.lastHoloScrollAt = 0;
    }
    this.holoTargetText = text;
    this.holoTargetSegments = rendered;
    this.holoFullClauses = splitSegmentsClauses(rendered);
    this.holoFinal = message.final === true;
    this.setData({
      assistantTurnId: turnId,
      turnConcepts,
      showConceptGuide: showGuide,
      userPartial: false
    }, () => {
      this.refreshHoloOpen();
      this.startHoloTyping();
    });
    if (firstLight) {
      try { wx.vibrateShort({ type: 'light' }); } catch (e) {}
    }
    if (showGuide) {
      if (this.guideTimer) clearTimeout(this.guideTimer);
      this.guideTimer = setTimeout(() => {
        this.guideTimer = null;
        if (!this.unloaded && this.data.showConceptGuide) this.dismissConceptGuide();
      }, 4500);
    }
  },

  dismissConceptGuide() {
    this.guideDone = true;
    try { wx.setStorageSync('voiceConceptGuideDone', 1); } catch (e) {}
    if (this.data.showConceptGuide) this.setData({ showConceptGuide: false });
  },

  onConceptTap(event) {
    const id = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.id;
    this.openConceptById(id);
  },

  openTurnConcepts() {
    const list = this.data.turnConcepts || [];
    if (!list.length) return;
    const id = this.data.activeConceptId && list.some((item) => item.id === this.data.activeConceptId)
      ? this.data.activeConceptId : list[0].id;
    this.openConceptById(id);
  },

  openConceptById(id) {
    const list = this.data.turnConcepts && this.data.turnConcepts.length
      ? this.data.turnConcepts
      : Object.values(this.conceptMeta || {});
    const concept = list.find((item) => item && item.id === id) || (this.conceptMeta && this.conceptMeta[id]);
    if (!concept) return;
    this.tapFeedback();
    this.dismissConceptGuide();
    if (this.sheetCloseTimer) { clearTimeout(this.sheetCloseTimer); this.sheetCloseTimer = null; }
    if (this.sheetOpenTimer) { clearTimeout(this.sheetOpenTimer); this.sheetOpenTimer = null; }
    this.setData({
      activeConcept: concept,
      activeConceptId: concept.id,
      sheetConceptList: list,
      conceptSheetMounted: true
    });
    this.sheetOpenTimer = setTimeout(() => {
      this.sheetOpenTimer = null;
      if (!this.unloaded && this.data.conceptSheetMounted) this.setData({ conceptSheetVisible: true });
    }, 16);
  },

  switchSheetConcept(event) {
    const id = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.id;
    const concept = (this.data.sheetConceptList || []).find((item) => item && item.id === id);
    if (!concept) return;
    this.tapFeedback();
    this.setData({ activeConcept: concept, activeConceptId: concept.id });
  },

  closeConceptSheet() {
    const viewedId = this.data.activeConceptId;
    if (viewedId) {
      const viewed = this.viewedConceptIds || (this.viewedConceptIds = new Set());
      viewed.add(viewedId);
      this.holoTargetSegments = (this.holoTargetSegments || []).map((item) => (
        item && item.id === viewedId ? Object.assign({}, item, { isViewed: true }) : item
      ));
      const clauses = (this.data.assistantClauses || []).map((clause) => Object.assign({}, clause, {
        segments: (clause.segments || []).map((seg) => (
          seg && seg.id === viewedId ? Object.assign({}, seg, { isViewed: true }) : seg
        ))
      }));
      this.setData({ assistantClauses: clauses });
    }
    this.setData({ conceptSheetVisible: false });
    if (this.sheetOpenTimer) { clearTimeout(this.sheetOpenTimer); this.sheetOpenTimer = null; }
    if (this.sheetCloseTimer) clearTimeout(this.sheetCloseTimer);
    this.sheetCloseTimer = setTimeout(() => {
      this.sheetCloseTimer = null;
      if (this.unloaded) return;
      this.setData({
        conceptSheetMounted: false,
        activeConcept: null,
        activeConceptId: '',
        sheetConceptList: []
      });
    }, 220);
  },

  copyActiveConcept() {
    const concept = this.data.activeConcept;
    if (!concept) return;
    const text = concept.term + '：' + (concept.definition || '')
      + (concept.analogy ? '\n打个比方：' + concept.analogy : '')
      + '\n来源：' + (concept.sourceLabel || '示例术语库 · 已校对');
    this.tapFeedback();
    wx.setClipboardData({
      data: text,
      success: () => wx.showToast({ title: '概念笔记已复制', icon: 'none' })
    });
  },

  centerActiveCaption() {
    if (this.unloaded || !this.inCall) return;
    if (Date.now() < (this.captionPauseUntil || 0)) return;
    if (this.captionCenterTimer) return;
    this.captionCenterTimer = setTimeout(() => {
      this.captionCenterTimer = null;
      if (this.unloaded || Date.now() < (this.captionPauseUntil || 0)) return;
      try {
        const query = wx.createSelectorQuery().in(this);
        query.select('.caption-scroll').boundingClientRect();
        query.select('.caption-scroll').scrollOffset();
        query.select('#captionActiveClause').boundingClientRect();
        query.select('.holo-caption-mask').boundingClientRect();
        query.exec((res) => {
          const sc = res && res[0], off = res && res[1], ac = res && res[2], mask = res && res[3];
          if (mask && mask.height) {
            const pad = Math.max(120, Math.round(mask.height / 2) + 24);
            if (Math.abs(pad - (this.data.captionPad || 140)) > 4) {
              this.setData({ captionPad: pad }, () => setTimeout(() => this.centerActiveCaption(), 90));
              return;
            }
          }
          if (!sc || !ac || !sc.height) return;
          const delta = (ac.top - sc.top) - ((sc.height - ac.height) / 2);
          const next = Math.max(0, Math.round((off && off.scrollTop || 0) + delta));
          if (Math.abs(next - ((off && off.scrollTop) || 0)) >= 2) this.setData({ captionScrollTop: next });
        });
      } catch (e) {}
    }, 100);
  },

  toggleCaptionSize() {
    this.tapFeedback();
    const next = !this.data.captionExpanded;
    this.setData({ captionExpanded: next }, () => {
      if (!next && this.currentTemplatePlan) {
        this.animateTemplatePlan(this.currentTemplatePlan, 0, true);
        setTimeout(() => this.centerActiveCaption(), 180);
      }
    });
  },

  onCaptionTouchStart() {
    this.captionPauseUntil = Date.now() + 4000;
  },

  onCaptionScroll() {
    this.captionPauseUntil = Date.now() + 4000;
  },

  setTranscript(field, text, partial) {
    const next = {};
    if (field === 'userText' && typeof partial === 'boolean') next.userPartial = partial;
    next[field] = text;
    if (field === 'userText') next.captionScrollTop = Math.max(0, (this.data.captionPad || 140) - 36);
    else {
      const scrollTop = this.scrollCaptionNext();
      if (scrollTop !== null) next.captionScrollTop = scrollTop;
    }
    this.setData(next, () => {
      this.refreshHoloOpen();
    });
  },

  appendAndSend(bytes) {
    const merged = new Uint8Array(this.pending.length + bytes.length);
    merged.set(this.pending, 0);
    merged.set(bytes, this.pending.length);
    let offset = 0;
    while (merged.length - offset >= FRAME_BYTES) {
      const frame = merged.slice(offset, offset + FRAME_BYTES);
      if (this.ws) {
        try { this.ws.send({ data: frame.buffer }); } catch (e) {}
      }
      offset += FRAME_BYTES;
    }
    this.pending = merged.slice(offset);
  },

  playPcm(arrayBuffer) {
    if (!this.audioCtx || this.playbackBlocked) return;
    try {
      if (this.audioCtx.state === 'suspended' && typeof this.audioCtx.resume === 'function') {
        try { this.audioCtx.resume(); } catch (e) {}
      }
      this.updateOrbEnergy(arrayBuffer);
      const view = new DataView(arrayBuffer);
      const samples = Math.floor(view.byteLength / 2);
      if (!samples) return;
      const now = this.audioCtx.currentTime || 0;
      let startAt = this.nextPlayTime || 0;
      const isFresh = !startAt || startAt < now + AUDIO_MIN_MARGIN;
      if (isFresh) {
        const lead = startAt ? AUDIO_UNDERRUN_LEAD : AUDIO_JITTER_LEAD;
        startAt = now + lead;
        this.audioRecoveryCount = (this.audioRecoveryCount || 0) + 1;
      }
      const buffer = this.audioCtx.createBuffer(1, samples, 24000);
      const channel = buffer.getChannelData(0);
      for (let i = 0; i < samples; i++) channel[i] = view.getInt16(i * 2, true) / 32768;
      if (isFresh) {
        const fade = Math.min(72, samples);
        for (let i = 0; i < fade; i++) channel[i] *= i / fade;
      }
      const source = this.audioCtx.createBufferSource();
      source.buffer = buffer;
      source.connect(this.audioCtx.destination);
      source.start(startAt);
      this.nextPlayTime = startAt + buffer.duration;
      this.activeSources.push(source);
      source.onended = () => {
        this.activeSources = this.activeSources.filter(item => item !== source);
        this.maybeSignalPlaybackEnded();
      };
    } catch (error) {
      console.warn('playback failed', error);
    }
  },

  maybeSignalPlaybackEnded() {
    if (!this.inCall || !this.audioEndedTurnId || this.activeSources.length > 0) return;
    const turnId = this.audioEndedTurnId;
    this.audioEndedTurnId = null;
    this.audioTurnId = null;
    if (this.data.speakingTurnId) this.setData({ speakingTurnId: '' });
    this.sendJson({ type: 'playback_ended', turnId });
  },

  stopPlayback() {
    for (const source of this.activeSources) {
      try { source.stop(); } catch (e) {}
    }
    this.activeSources = [];
    this.nextPlayTime = 0;
    if (this.orbScale !== 1) {
      this.orbScale = 1;
      this.setData({ orbScale: 1 });
    }
  },

  toggleMute() {
    this.tapFeedback();
    const muted = !this.muted;
    this.muted = muted;
    this.setData({
      muted,
      hint: muted ? '已静音，点一下恢复说话。' : (this.data.inCall ? '已恢复，继续说。' : this.data.hint)
    });
  },

  interrupt() {
    if (!this.data.inCall) return;
    this.tapFeedback();
    this.playbackBlocked = true;
    const cancelled = this.data.speakingTurnId || this.data.assistantTurnId;
    if (cancelled && this.cancelledTurns) this.cancelledTurns.add(cancelled);
    if (this.applyAssistantTimer) { clearTimeout(this.applyAssistantTimer); this.applyAssistantTimer = null; }
    this.pendingAssistantMessage = null;
    this.stopHoloTyping();
    this.cancelTemplateAnimation();
    this.sendJson({ type: 'interrupt' });
    this.stopPlayback();
    this.setCallState('listening', '好，你说。');
  },

  hangup() {
    this.tapFeedback('medium');
    this.sendJson({ type: 'stop' });
    this.endCall('call_ended');
  },

  cleanupMedia() {
    this.reconnecting = false;
    this.reconnectAttempts = 0;
    this.reconnectInFlight = false;
    this.reconnectRunner = null;
    if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
    this.stopHeartbeat();
    this.dialToneBuffer = null;
    if (this.applyAssistantTimer) { clearTimeout(this.applyAssistantTimer); this.applyAssistantTimer = null; }
    this.pendingAssistantMessage = null;
    if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
    this.stopDialTone();
    this.stopPlayback();
    this.recorderActive = false;
    this.recorderRestarting = false;
    this.lastRecorderFrameAt = 0;
    if (this.recorder) {
      try { this.recorder.stop(); } catch (e) {}
    }
    try { this.ws && this.ws.close({ code: 1000, reason: 'call_ended' }); } catch (e) {}
    this.ws = null;
    try { this.audioCtx && this.audioCtx.close(); } catch (e) {}
    this.audioCtx = null;
    this.pending = new Uint8Array(0);
    this.audioTurnId = null;
    this.audioEndedTurnId = null;
    this.stopHoloTyping();
    this.currentTemplatePlan = null;
    this.cancelTemplateAnimation();
    this.diagramDrawSeq = (this.diagramDrawSeq || 0) + 1;
    if (this.diagramDrawTimer) { clearTimeout(this.diagramDrawTimer); this.diagramDrawTimer = null; }
    if (this.captionCenterTimer) { clearTimeout(this.captionCenterTimer); this.captionCenterTimer = null; }
    if (this.holoCrystalTimer) { clearTimeout(this.holoCrystalTimer); this.holoCrystalTimer = null; }
    if (this.holoGlitchTimer) { clearTimeout(this.holoGlitchTimer); this.holoGlitchTimer = null; }
    this.holoTargetText = '';
    this.holoTargetSegments = [];
    this.holoRevealChars = 0;
  },

  cleanup() {
    this.inCall = false;
    this.clearMicroTimers();
    this.stopTimer();
    this.cleanupMedia();
    try { wx.setKeepScreenOn({ keepScreenOn: false }); } catch (e) {}
  },

  endCall(reason) {
    if (this.stopping) return;
    this.stopping = true;
    this.inCall = false;
    this.muted = false;
    this.stopTimer();
    this.cleanupMedia();
    try { wx.setKeepScreenOn({ keepScreenOn: false }); } catch (e) {}
    const reasonText = reason === 'call_ended' ? '通话已结束，想聊随时再打给我。'
      : reason === 'recorder_error' ? '录音出现异常，请重新开始。'
        : (reason || '通话已结束');
    if (this.interruptFlashTimer) { clearTimeout(this.interruptFlashTimer); this.interruptFlashTimer = null; }
    this.setData({ inCall: false, ended: true, starting: false, muted: false, errorText: '', interruptedFlash: false, userPartial: false, speakingTurnId: '', holoOpen: false, holoDecoding: false, decodeTail: '' });
    this.setCallState('ended', reasonText);
    setTimeout(() => { this.stopping = false; }, 300);
  }
});
