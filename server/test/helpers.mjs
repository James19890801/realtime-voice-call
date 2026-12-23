import { EventEmitter } from 'node:events';

export class FakeAsr extends EventEmitter {
  constructor(options = {}) {
    super();
    this.options = options;
    this.audio = [];
    this.closed = false;
    this.connected = false;
  }
  async connect() { this.connected = true; }
  sendAudio(buffer) { this.audio.push(Buffer.from(buffer)); }
  finish() {}
  close() { this.closed = true; }
}

export class FakeWs {
  constructor() {
    this.readyState = 1;
    this.sent = [];
    this.binary = [];
    this.closed = false;
  }
  send(data, options) {
    if (typeof data === 'string') this.sent.push(JSON.parse(data));
    else this.binary.push(Buffer.isBuffer(data) ? data : Buffer.from(data));
  }
  close() { this.readyState = 3; this.closed = true; }
  json(type) { return this.sent.filter(item => item.type === type); }
}

export function sessionConfig(overrides = {}) {
  return {
    session: {
      maxCallMs: 60_000, idleTimeoutMs: 60_000, maxTurns: 20, maxAnswerChars: 400,
      ttsChunkChars: 240, allowTextInput: true, greeting: false,
      greetingText: '喂，我是小詹，你说。', maxConcurrentCalls: 4,
      sessionsPerIpPerWindow: 10, sessionWindowMs: 600_000, tokenTtlMs: 180_000
    },
    asr: { url: 'wss://example.invalid', apiKey: 'test-key', sampleRate: 16000 },
    tts: { endpoint: 'https://example.invalid/tts', apiKey: 'test-key', ownerVoice: 'voice_test', timeoutMs: 5000 },
    chat: null,
    qcaBrain: { answer: async () => ({ text: '你好，我是小詹。' }) },
    policyDigest: 'a'.repeat(64),
    persona: '你是小詹。',
    voiceRules: '语音规则',
    ...overrides
  };
}

export function fakeStreamTtsFactory({ chunks = 2, chunkBytes = 4800, delayMs = 0, hold = false, onCall } = {}) {
  return async ({ text, language, signal, onAudio }) => {
    onCall?.({ text, language, signal });
    let aborted = false;
    const abort = () => { aborted = true; };
    signal?.addEventListener('abort', abort, { once: true });
    try {
      for (let i = 0; i < chunks; i++) {
        if (aborted || signal?.aborted) throw abortError();
        onAudio(Buffer.alloc(chunkBytes, i + 1));
        if (delayMs) await new Promise(resolve => setTimeout(resolve, delayMs));
      }
      if (hold) {
        await new Promise((resolve, reject) => {
          if (signal?.aborted) return reject(abortError());
          const timer = setTimeout(resolve, 3000);
          signal?.addEventListener('abort', () => { clearTimeout(timer); reject(abortError()); }, { once: true });
        });
      }
      return { bytes: chunks * chunkBytes, chunks, durationMs: chunks * chunkBytes / 48, script: text, lang: language };
    } finally {
      signal?.removeEventListener('abort', abort);
    }
  };
}

function abortError() {
  const error = new Error('aborted');
  error.name = 'AbortError';
  error.code = 'aborted';
  return error;
}

export function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
