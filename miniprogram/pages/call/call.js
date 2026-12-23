const config = require('../../config.js');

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
const DIAL_MIN_MS = 4200;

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
    this.pending = new Uint8Array(0);
    this.timerHandle = null;
    this.startedAt = 0;
    this.muted = false;
    this.inCall = false;
    this.stopping = false;
    this.recorderActive = false;
    this.pendingStart = false;
    this.orbScale = 1;
    this.lastEnergyTs = 0;
    this.audioTurnId = null;
    this.audioEndedTurnId = null;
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
    this.unloaded = false;
    if (typeof wx.setInnerAudioOption === 'function') {
      try { wx.setInnerAudioOption({ obeyMuteSwitch: false, speakerOn: true }); } catch (e) {}
    }
    this.initRecorder();
  },

  onShow() {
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
    this.setData(next);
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

  postJson(path, data) {
    return new Promise((resolve, reject) => {
      wx.request({
        url: config.apiBase + path,
        method: 'POST',
        header: { 'content-type': 'application/json' },
        data,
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
    });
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
    this.ensureAudioContext();
    this.startDialTone();
    this.seenConceptIds = new Set();
    this.viewedConceptIds = new Set();
    this.conceptMeta = {};
    this.clearMicroTimers();
    this.captionPauseUntil = 0;
    this.lastTimerText = '00:00';
    this.setData({
      starting: true, ended: false, muted: false, errorText: '',
      userText: '', userPartial: false, assistantText: '', assistantSegments: [],
      assistantTurnId: '', speakingTurnId: '', turnConcepts: [], showConceptGuide: false,
      activeConceptId: '', sheetConceptList: [], conceptSheetMounted: false,
      conceptSheetVisible: false, activeConcept: null, interruptedFlash: false,
      timerText: '00:00', showPermissionSheet: false, permissionHint: '', permissionSubHint: ''
    });
    this.setCallState('connecting', '正在连接小詹…');
    try {
      if (config.privacyCheck !== false) await this.ensurePrivacy();
      await this.ensureRecordPermission();
      const session = await this.requestSession(this.profile);
      this.ensureAudioContext();
      await this.openSocket(session);
      const remainingDial = Math.max(0, DIAL_MIN_MS - (Date.now() - (this.dialStartedAt || Date.now())));
      if (remainingDial > 0) await new Promise(resolve => setTimeout(resolve, remainingDial));
      if (this.unloaded) { this.cleanupMedia(); return; }
      this.stopDialTone();
      this.startRecorder();
      this.sendJson({ type: 'start', greet: true });
      this.startTimer();
      this.inCall = true;
      this.muted = false;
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
    return new Promise((resolve, reject) => {
      const wsBase = config.apiBase.replace(/^https:/, 'wss:').replace(/^http:/, 'ws:').replace(/\/$/, '');
      const task = wx.connectSocket({
        url: wsBase + '/ws?token=' + encodeURIComponent(session.token),
        tcpNoDelay: true,
        success: () => {},
        fail: () => reject(fail('无法连接语音服务，请检查网络。', 'socket'))
      });
      this.ws = task;
      let opened = false;
      const timeout = setTimeout(() => { if (!opened) reject(fail('连接超时，请稍后再试。', 'timeout')); }, 10000);
      task.onOpen(() => {
        opened = true;
        clearTimeout(timeout);
        resolve();
      });
      task.onMessage((res) => {
        if (typeof res.data === 'string') {
          try { this.handleEvent(JSON.parse(res.data)); } catch (e) { console.warn('bad event', e); }
        } else {
          this.playPcm(res.data);
        }
      });
      task.onError(() => {
        clearTimeout(timeout);
        if (!opened) reject(fail('语音服务连接失败，请稍后再试。', 'socket'));
        else if (this.inCall) this.endCall('连接出现波动，请重新开始。');
      });
      task.onClose(() => {
        clearTimeout(timeout);
        if (!opened) reject(fail('语音服务连接已关闭。', 'socket'));
        else if (this.inCall) this.endCall('通话连接已断开。');
      });
    });
  },

  initRecorder() {
    try {
      const recorder = wx.getRecorderManager();
      this.recorder = recorder;
      recorder.onFrameRecorded((res) => {
        if (!this.inCall || this.muted || !res || !res.frameBuffer) return;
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
    this.recorder.start({
      duration: 600000,
      sampleRate: 16000,
      numberOfChannels: 1,
      format: 'PCM',
      frameSize: 2
    });
  },

  updateOrbEnergy(arrayBuffer) {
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
      case 'ready':
        if (this.data.starting) break;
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
      case 'audio_start':
        this.audioEndedTurnId = null;
        this.stopPlayback();
        this.audioTurnId = message.turnId || null;
        if (message.turnId && message.turnId !== this.data.speakingTurnId) {
          this.setData({ speakingTurnId: message.turnId });
        }
        break;
      case 'audio_end':
        this.audioEndedTurnId = message.turnId || this.audioTurnId;
        this.maybeSignalPlaybackEnded();
        break;
      case 'audio_clear':
        this.audioTurnId = null;
        this.audioEndedTurnId = null;
        this.stopPlayback();
        if (this.data.speakingTurnId) this.setData({ speakingTurnId: '' });
        break;
      case 'interrupted':
        this.audioTurnId = null;
        this.audioEndedTurnId = null;
        this.stopPlayback();
        if (this.data.speakingTurnId) this.setData({ speakingTurnId: '' });
        this.flashInterrupted();
        this.setCallState('listening', '好，你说。');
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

  applyAssistantMessage(message) {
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
    const next = {
      assistantText: text,
      assistantSegments: rendered,
      assistantTurnId: message.turnId || ('turn_' + Date.now()),
      turnConcepts,
      showConceptGuide: showGuide,
      userPartial: false
    };
    const scrollTop = this.scrollCaptionNext();
    if (scrollTop !== null) next.captionScrollTop = scrollTop;
    this.setData(next);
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
      const segments = (this.data.assistantSegments || []).map((item) => (
        item && item.type === 'concept' && item.id === viewedId
          ? Object.assign({}, item, { isViewed: true })
          : item
      ));
      this.setData({ assistantSegments: segments });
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
      + '\n来源：' + (concept.sourceLabel || 'AI 私塾标准术语库 · 已校对');
    this.tapFeedback();
    wx.setClipboardData({
      data: text,
      success: () => wx.showToast({ title: '概念笔记已复制', icon: 'none' })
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
    const scrollTop = this.scrollCaptionNext();
    if (scrollTop !== null) next.captionScrollTop = scrollTop;
    this.setData(next);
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
    if (!this.audioCtx) return;
    try {
      this.updateOrbEnergy(arrayBuffer);
      const view = new DataView(arrayBuffer);
      const samples = Math.floor(view.byteLength / 2);
      if (!samples) return;
      const buffer = this.audioCtx.createBuffer(1, samples, 24000);
      const channel = buffer.getChannelData(0);
      for (let i = 0; i < samples; i++) channel[i] = view.getInt16(i * 2, true) / 32768;
      const source = this.audioCtx.createBufferSource();
      source.buffer = buffer;
      source.connect(this.audioCtx.destination);
      const now = this.audioCtx.currentTime || 0;
      const startAt = Math.max(now + 0.08, this.nextPlayTime || 0);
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
    this.stopDialTone();
    this.stopPlayback();
    this.recorderActive = false;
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
    this.setData({ inCall: false, ended: true, starting: false, muted: false, errorText: '', interruptedFlash: false, userPartial: false, speakingTurnId: '' });
    this.setCallState('ended', reasonText);
    setTimeout(() => { this.stopping = false; }, 300);
  }
});
