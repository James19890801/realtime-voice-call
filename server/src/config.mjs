import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const SERVICE_ROOT = resolve(__dirname, '..');
export const SERVICE_VERSION = '1.0.0';

function readText(path, fallback = '') {
  try { return readFileSync(path, 'utf8'); } catch { return fallback; }
}

function truncateUtf8(value, maxBytes) {
  const text = String(value || '');
  if (Buffer.byteLength(text) <= maxBytes) return text;
  let out = '';
  let bytes = 0;
  for (const ch of text) {
    const size = Buffer.byteLength(ch);
    if (bytes + size > maxBytes) break;
    out += ch;
    bytes += size;
  }
  return out;
}

export function loadConfig({ env = process.env, configPath = env.VOICE_CALL_CONFIG || '/etc/voice-call/config.json', logger = () => {} } = {}) {
  let file = {};
  if (configPath && existsSync(configPath)) {
    file = JSON.parse(readFileSync(configPath, 'utf8'));
  } else if (configPath) {
    throw Object.assign(Error('voice_call_config_missing'), { code: 'config_missing' });
  }
  const root = serviceRootFor(configPath, env);
  const speechRequestPath = file.speechModulePath || '/opt/voice-call/integrations/speech.mjs';
  const persona = file.persona || readText(join(root, 'prompts', 'persona.md'), '');
  const voiceRules = file.voiceRules || readText(join(root, 'prompts', 'voice-rules.md'), '');
  const accessCode = env.VOICE_CALL_ACCESS_CODE ?? file.accessCode ?? '';
  const ownerVoice = env.VOICE_OWNER_ID ?? file.ownerVoice ?? (file.voiceFile ? readText(file.voiceFile, '').trim() : '');
  const sessionSecret = env.VOICE_CALL_SESSION_SECRET ?? file.sessionSecret ?? '';
  const config = {
    serviceVersion: SERVICE_VERSION,
    host: file.host || '127.0.0.1',
    port: Number(env.VOICE_CALL_PORT || env.PORT || file.port || 18780),
    accessCode: String(accessCode || ''),
    sessionSecret: String(sessionSecret || ''),
    auth: {
      required: file.auth?.required !== false,
      hubBaseUrl: file.auth?.hubBaseUrl || env.VOICE_CALL_HUB_BASE_URL || 'http://127.0.0.1:8910',
      requireLearningAccess: file.auth?.requireLearningAccess !== false,
      allowAccessCodeLoopback: file.auth?.allowAccessCodeLoopback !== false,
      timeoutMs: Number(file.auth?.timeoutMs || 4000)
    },
    session: {
      tokenTtlMs: Number(file.session?.tokenTtlMs || 180_000),
      maxCallMs: Number(file.session?.maxCallMs || 900_000),
      idleTimeoutMs: Number(file.session?.idleTimeoutMs || 180_000),
      maxTurns: Number(file.session?.maxTurns || 60),
      maxAnswerChars: Number(file.session?.maxAnswerChars || 400),
      ttsChunkChars: Number(file.session?.ttsChunkChars || 240),
      utteranceDebounceMs: Number(file.session?.utteranceDebounceMs ?? 120),
      echoGuardMs: Number(file.session?.echoGuardMs ?? 700),
      bargeLoudRms: Number(file.session?.bargeLoudRms ?? 0.16),
      bargeNoiseMultiplier: Number(file.session?.bargeNoiseMultiplier ?? 2),
      historyMaxTokens: Number(file.session?.historyMaxTokens || 200_000),
      historyCompressAtTokens: Number(file.session?.historyCompressAtTokens || 180_000),
      historySummaryMaxChars: Number(file.session?.historySummaryMaxChars || 8000),
      allowTextInput: file.session?.allowTextInput === true || env.VOICE_CALL_ALLOW_TEXT === '1',
      greeting: file.session?.greeting !== false,
      greetingText: file.session?.greetingText || '喂，我是小詹，你说。',
      maxConcurrentCalls: Number(file.session?.maxConcurrentCalls || 4),
      sessionsPerIpPerWindow: Number(file.session?.sessionsPerIpPerWindow || 12),
      sessionsPerProfilePerWindow: Number(file.session?.sessionsPerProfilePerWindow || 10),
      sessionWindowMs: Number(file.session?.sessionWindowMs || 10 * 60_000)
    },
    asr: {
      url: file.asrUrl || env.VOICE_CALL_ASR_URL || 'wss://maas.qianwenaiapi.com/api-ws/v1/realtime?model=qwen3-asr-flash-realtime',
      apiKey: env.DASHSCOPE_API_KEY || file.dashscopeApiKey || '',
      sampleRate: 16000,
      threshold: Number(file.asrThreshold ?? 0.2),
      silenceDurationMs: Number(file.asrSilenceMs ?? 380),
      prefixPaddingMs: Number(file.asrPrefixMs ?? 300)
    },
    tts: {
      endpoint: file.ttsEndpoint || env.VOICE_CALL_TTS_ENDPOINT || 'https://maas.qianwenaiapi.com/api/v1/services/audio/tts/SpeechSynthesizer',
      apiKey: env.DASHSCOPE_API_KEY || file.dashscopeApiKey || '',
      ownerVoice: String(ownerVoice || '').trim(),
      speechRequestPath,
      rate: Number(file.ttsRate || env.VOICE_CALL_TTS_RATE || 1.3),
      voiceMode: file.ttsVoiceMode || env.VOICE_CALL_TTS_VOICE_MODE || 'clone',
      designVoiceModel: file.ttsDesignVoiceModel || env.VOICE_CALL_TTS_DESIGN_MODEL || 'cosyvoice-v3.5-plus',
      designVoiceId: file.ttsDesignVoiceId || env.VOICE_CALL_TTS_DESIGN_VOICE_ID || '',
      designVoiceInstruction: file.ttsDesignVoiceInstruction || env.VOICE_CALL_TTS_DESIGN_INSTRUCTION || '',
      timeoutMs: Number(file.ttsTimeoutMs || 45_000)
    },
    chat: {
      endpoint: file.chatEndpoint || env.VOICE_CALL_CHAT_ENDPOINT || 'https://maas.qianwenaiapi.com/compatible-mode/v1/chat/completions',
      apiKey: env.DASHSCOPE_API_KEY || file.dashscopeApiKey || '',
      model: file.chatModel || env.VOICE_CALL_CHAT_MODEL || 'qwen-plus',
      timeoutMs: Number(file.chatTimeoutMs || 20_000)
    },
    voiceRoute: {
      enabled: file.voiceRoute?.enabled !== false,
      maxChars: Number(file.voiceRoute?.maxChars ?? file.fastBrain?.maxChars ?? 80)
    },
    qca: {
      agentId: file.agentId || env.QCA_AGENT_ID || '',
      environmentId: file.environmentId || env.QCA_ENVIRONMENT_ID || '',
      pat: env.QCA_PAT || file.qcaPat || '',
      runtimeModulePath: file.qcaRuntimePath || '/opt/voice-call/integrations/qoder-runtime.mjs',
      toolPolicyModulePath: file.toolPolicyModulePath || '/opt/voice-call/integrations/qoder-tool-parameter-policy.mjs',
      promptModulePath: file.promptModulePath || '/opt/voice-call/integrations/current-request-prompt.mjs',
      timeoutMs: Number(file.qcaTimeoutMs || 45_000),
      fastEnabled: file.qcaFastEnabled !== false,
      fastModel: file.qcaFastModel || 'dfmodel',
      fastEffort: file.qcaFastEffort || 'low',
      fastContextWindow: Number(file.qcaFastContextWindow || 200_000)
    },
    persona: truncateUtf8(persona, 8000),
    voiceRules: truncateUtf8(voiceRules, 16_000),
    miniprogram: {
      enabled: file.miniprogram?.enabled !== false,
      appId: file.miniprogram?.appId || env.WX_MINIPROGRAM_APPID || '',
      reviewBindCode: env.VOICE_CALL_REVIEW_CODE || file.miniprogram?.reviewBindCode || '',
      reviewName: env.VOICE_CALL_REVIEW_NAME || file.miniprogram?.reviewName || '',
      reviewPhone: env.VOICE_CALL_REVIEW_PHONE || file.miniprogram?.reviewPhone || '',
      bindTtlMs: Number(file.miniprogram?.bindTtlMs || 10 * 60_000),
      grantTtlMs: Number(file.miniprogram?.grantTtlMs || 30 * 24 * 3600_000)
    },
    miniprogramStorePath: env.VOICE_CALL_MINIPROGRAM_DB || file.miniprogramStorePath || '/var/lib/voice-call/miniprogram.sqlite',
    identityContextPath: file.identityContextPath || env.VOICE_CALL_IDENTITY_CONTEXT_PATH || '/var/lib/voice-call/identity-context.json',
    voiceEngine: file.voiceEngine || env.VOICE_CALL_ENGINE || 'cascade',
    live: {
      enabled: file.live?.enabled !== false,
      url: file.live?.url || env.VOICE_CALL_LIVE_URL || 'wss://maas.qianwenaiapi.com/api-ws/v1/live?model=qwen-audio-3.1-live',
      frontModel: file.live?.frontModel || env.VOICE_CALL_LIVE_MODEL || 'qwen-audio-4.0-realtime-preview',
      voice: file.live?.voice || env.VOICE_CALL_LIVE_VOICE || 'wulong',
      greetingTriggerPath: file.live?.greetingTriggerPath || env.VOICE_CALL_LIVE_GREETING || '/var/lib/voice-call/greeting-trigger.pcm',
      greetingAudioPath: file.live?.greetingAudioPath || env.VOICE_CALL_LIVE_GREETING_AUDIO || '/var/lib/voice-call/greeting-audio.pcm',
      greetingText: file.live?.greetingText || '嗯，在的在的，你说，我听着呢。'
    },
    aiproAuth: {
      enabled: file.aiproAuth?.enabled !== false,
      keyFile: file.aiproAuth?.keyFile || env.VOICE_CALL_AIPRO_KEY_FILE || '/etc/voice-call/aipro-signing.key',
      baseUrl: file.aiproAuth?.baseUrl || 'https://your-domain.example',
      superadminIds: Array.isArray(file.aiproAuth?.superadminIds)
        ? file.aiproAuth.superadminIds.map(String)
        : String(env.VOICE_CALL_SUPERADMIN_IDS || '').split(',').map(s => s.trim()).filter(Boolean),
      readerIds: Array.isArray(file.aiproAuth?.readerIds)
        ? file.aiproAuth.readerIds.map(String)
        : String(env.VOICE_CALL_READER_IDS || '').split(',').map(s => s.trim()).filter(Boolean)
    },
    policyDigest: createHash('sha256').update([persona, voiceRules].join('\n\n')).digest('hex'),
    metricsPath: env.VOICE_CALL_METRICS_PATH ?? file.metricsPath ?? '/var/lib/voice-call/metrics.sqlite',
    h5Dir: file.h5Dir || join(SERVICE_ROOT, 'src', 'h5'),
    logLevel: env.VOICE_CALL_LOG_LEVEL || file.logLevel || 'info'
  };
  return config;
}

function serviceRootFor(configPath, env) {
  if (env.VOICE_CALL_ROOT) return resolve(env.VOICE_CALL_ROOT);
  const fromEnv = env.VOICE_CALL_CONFIG ? resolve(dirname(env.VOICE_CALL_CONFIG), '..') : null;
  // Configured prompts are packaged inside the service directory.
  const localPrompts = join(SERVICE_ROOT, 'prompts');
  if (existsSync(localPrompts)) return SERVICE_ROOT;
  if (fromEnv) return fromEnv;
  return SERVICE_ROOT;
}

export async function loadSpeechRequest(config) {
  const path = config.tts.speechRequestPath;
  if (path) {
    try {
      const mod = await import(pathToFileURL(path).href);
      if (typeof mod.speechRequest === 'function') return { speechRequest: mod.speechRequest, source: 'production' };
    } catch {
      /* fall back to bundled profile */
    }
  }
  const bundled = await import('./voice-profile.mjs');
  return { speechRequest: bundled.speechRequest, source: 'bundled' };
}

export function validateRuntimeConfig(config) {
  const errors = [];
  if (config.auth?.required !== false) {
    if (!config.auth?.hubBaseUrl) errors.push('hub_auth_not_configured');
  } else if (!config.accessCode || config.accessCode.length < 6) {
    errors.push('access_code_not_configured');
  }
  if (!config.sessionSecret || config.sessionSecret.length < 32) errors.push('session_secret_not_configured');
  if (!config.asr.apiKey) errors.push('dashscope_key_not_configured');
  if (!config.tts.ownerVoice) errors.push('owner_voice_not_configured');
  if (!config.qca.agentId || !config.qca.environmentId || !config.qca.pat) errors.push('qca_not_configured');
  if (!config.persona || !config.voiceRules) errors.push('prompts_not_configured');
  return errors;
}
