import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import WebSocket from 'ws';

const args = Object.fromEntries(process.argv.slice(2).map(arg => {
  const at = arg.indexOf('=');
  return at > 0 ? [arg.slice(2, at), arg.slice(at + 1)] : [arg.replace(/^--/, ''), true];
}));
const base = (args.base || 'http://127.0.0.1:18781').replace(/\/$/, '');
const codeFile = args['code-file'] || '/etc/voice-call/access-code';
let accessCode = args.code || null;
function resolveCode() {
  if (!accessCode) accessCode = readFileSync(codeFile, 'utf8').trim();
  return accessCode;
}
const fixedWsUrl = args['ws-url'] || null;
const audioDir = args['audio-dir'] || '/var/lib/voice-call/test-audio';
const outDir = args.out || '/var/lib/voice-call/integration-results';
const mode = args.mode || 'all';
const apiKey = process.env.DASHSCOPE_API_KEY || '';
mkdirSync(outDir, { recursive: true, mode: 0o700 });

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function writeWav24(path, pcm) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0); header.writeUInt32LE(36 + pcm.length, 4); header.write('WAVE', 8);
  header.write('fmt ', 12); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22); header.writeUInt32LE(24000, 24); header.writeUInt32LE(48000, 28);
  header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34); header.write('data', 36); header.writeUInt32LE(pcm.length, 40);
  const wav = Buffer.concat([header, pcm]);
  writeFileSync(path, wav, { mode: 0o600 });
  return wav;
}

async function transcribeWav(wav) {
  if (!apiKey) return null;
  try {
    const response = await fetch('https://maas.qianwenaiapi.com/compatible-mode/v1/chat/completions', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(60000),
      headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'qwen3-asr-flash',
        messages: [{ role: 'user', content: [{ type: 'input_audio', input_audio: { data: 'data:audio/wav;base64,' + wav.toString('base64') } }] }],
        stream: false,
        asr_options: { enable_itn: true }
      })
    });
    if (!response.ok) return { error: 'asr_http_' + response.status };
    const payload = await response.json();
    const content = payload.choices?.[0]?.message?.content;
    const text = typeof content === 'string' ? content : Array.isArray(content) ? content.map(x => typeof x === 'string' ? x : x?.text || '').join('') : '';
    const language = payload.choices?.[0]?.message?.annotations?.find?.(x => x?.type === 'audio_info')?.language;
    return { text, language };
  } catch (error) {
    return { error: error?.message || 'asr_error' };
  }
}

function resample24to16(pcm) {
  const samples = Math.floor(pcm.length / 2);
  const outSamples = Math.floor(samples * 2 / 3);
  const out = Buffer.alloc(outSamples * 2);
  for (let i = 0; i < outSamples; i++) {
    const pos = i * 1.5;
    const a = pcm.readInt16LE(Math.floor(pos) * 2);
    const b = pcm.readInt16LE(Math.min(samples - 1, Math.floor(pos) + 1) * 2);
    const value = Math.round(a + (b - a) * (pos - Math.floor(pos)));
    out.writeInt16LE(Math.max(-32768, Math.min(32767, value)), i * 2);
  }
  return out;
}

async function newSession({ greet = false } = {}) {
  let wsUrl = fixedWsUrl;
  if (!wsUrl) {
    const response = await fetch(base + '/voice-call/session', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: resolveCode(), client: 'integration' })
    });
    const session = await response.json();
    if (!response.ok) throw new Error('session_' + response.status + '_' + (session.error || 'unknown'));
    wsUrl = base.replace(/^http/, 'ws') + session.wsPath;
  }
  const ws = new WebSocket(wsUrl);
  const events = [];
  const audioByTurn = new Map();
  let currentTurn = null;
  let echoTarget = null;
  const listeners = new Set();
  let closedByTest = false;
  ws.on('message', (data, isBinary) => {
    if (isBinary) {
      const buf = Buffer.from(data);
      const entry = audioByTurn.get(currentTurn) || { chunks: [], bytes: 0 };
      entry.chunks.push(buf);
      entry.bytes += buf.length;
      audioByTurn.set(currentTurn, entry);
      if (echoTarget) echoTarget(buf);
      return;
    }
    let event;
    try { event = JSON.parse(data.toString()); } catch { return; }
    event._at = Date.now();
    events.push(event);
    if (event.type === 'audio_start') {
      currentTurn = event.turnId;
      if (!audioByTurn.has(currentTurn)) audioByTurn.set(currentTurn, { chunks: [], bytes: 0 });
    }
    if (event.type === 'audio_clear' || event.type === 'ended') currentTurn = null;
    for (const listener of [...listeners]) listener(event);
  });
  await new Promise((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
    setTimeout(() => reject(new Error('ws_connect_timeout')), 8000);
  });
  const queue = [];
  let frames = 0;
  const pump = setInterval(() => {
    if (ws.readyState !== WebSocket.OPEN) return;
    let frame = Buffer.alloc(1280);
    if (queue.length) {
      const head = queue[0];
      const take = Math.min(1280, head.length);
      head.copy(frame, 0, 0, take);
      if (take === head.length) queue.shift();
      else queue[0] = head.subarray(take);
    }
    frames++;
    ws.send(frame);
  }, 40);
  const api = {
    ws, events, audioByTurn, queue, frames, get frames() { return frames; },
    sendJson: obj => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj)); },
    enqueue: buf => { queue.push(Buffer.from(buf)); },
    enqueuePcm: name => { api.enqueue(readFileSync(join(audioDir, name + '.pcm'))); },
    setEchoTarget: fn => { echoTarget = fn; },
    waitFor(predicate, timeoutMs = 30000) {
      return new Promise((resolve, reject) => {
        const existing = events.find(predicate);
        if (existing) return resolve(existing);
        const timer = setTimeout(() => { listeners.delete(listener); reject(new Error('wait_timeout')); }, timeoutMs);
        function listener(event) {
          if (predicate(event)) { clearTimeout(timer); listeners.delete(listener); resolve(event); }
        }
        listeners.add(listener);
      });
    },
    pcmFor(turnId) {
      const entry = audioByTurn.get(turnId);
      return entry ? Buffer.concat(entry.chunks) : Buffer.alloc(0);
    },
    async close() {
      if (closedByTest) return;
      closedByTest = true;
      clearInterval(pump);
      try { api.sendJson({ type: 'stop' }); } catch {}
      await sleep(80);
      try { ws.close(); } catch {}
      await sleep(80);
    }
  };
  if (!greet) api.sendJson({ type: 'start', greet: false });
  await api.waitFor(e => e.type === 'ready', 10000);
  if (greet) api.sendJson({ type: 'start', greet: true });
  return api;
}

function summarize(session, extra = {}) {
  return {
    ...extra,
    events: session.events.map(e => ({ type: e.type, at: e._at, ...(e.text ? { text: e.text } : {}), ...(e.lang ? { lang: e.lang } : {}), ...(e.reason ? { reason: e.reason } : {}), ...(e.code ? { code: e.code } : {}), ...(e.state ? { state: e.state } : {}) })),
    audioBytes: Object.fromEntries([...session.audioByTurn.entries()].map(([k, v]) => [k, v.bytes]))
  };
}

async function modeNormal() {
  const s = await newSession();
  try {
    const result = { mode: 'normal', startedAt: Date.now() };
    const qSentAt = Date.now();
    s.enqueuePcm('q1');
    const transcript = await s.waitFor(e => e.type === 'user_transcript' && e.final, 20000);
    const assistant = await s.waitFor(e => e.type === 'assistant_text' && e.final, 30000);
    const audioStart = await s.waitFor(e => e.type === 'audio_start' && e.turnId === assistant.turnId, 30000);
    const audioEnd = await s.waitFor(e => e.type === 'audio_end' && e.turnId === assistant.turnId, 30000);
    result.timings = {
      transcriptMs: transcript._at - qSentAt,
      answerMs: assistant._at - transcript._at,
      firstAudioMs: audioStart._at - assistant._at,
      audioStreamMs: audioEnd._at - audioStart._at
    };
    result.transcript = transcript.text;
    result.answer = assistant.text;
    result.lang = assistant.lang;
    await sleep(500);
    const pcm = s.pcmFor(audioStart.turnId);
    const wavPath = join(outDir, 'normal-answer.wav');
    const wav = writeWav24(wavPath, pcm);
    result.audioFile = wavPath;
    result.audioBytes = pcm.length;
    result.asrCheck = await transcribeWav(wav);
    return { ...result, ...summarize(s) };
  } finally { await s.close(); }
}

async function modeEnglish() {
  const s = await newSession();
  try {
    const result = { mode: 'english' };
    const qSentAt = Date.now();
    s.enqueuePcm('q2');
    const transcript = await s.waitFor(e => e.type === 'user_transcript' && e.final, 20000);
    const assistant = await s.waitFor(e => e.type === 'assistant_text' && e.final, 30000);
    const audioStart = await s.waitFor(e => e.type === 'audio_start' && e.turnId === assistant.turnId, 30000);
    const audioEnd = await s.waitFor(e => e.type === 'audio_end' && e.turnId === assistant.turnId, 30000);
    result.timings = { transcriptMs: transcript._at - qSentAt, answerMs: assistant._at - transcript._at, firstAudioMs: audioStart._at - assistant._at };
    result.transcript = transcript.text;
    result.answer = assistant.text;
    result.lang = assistant.lang;
    const pcm = s.pcmFor(audioStart.turnId);
    const wavPath = join(outDir, 'english-answer.wav');
    const wav = writeWav24(wavPath, pcm);
    result.audioFile = wavPath;
    result.audioBytes = pcm.length;
    result.asrCheck = await transcribeWav(wav);
    return { ...result, ...summarize(s) };
  } finally { await s.close(); }
}

async function modeBarge() {
  const s = await newSession();
  try {
    const result = { mode: 'barge' };
    s.enqueuePcm('q3');
    const firstAssistant = await s.waitFor(e => e.type === 'assistant_text' && e.final, 40000);
    const firstAudioStart = await s.waitFor(e => e.type === 'audio_start' && e.turnId === firstAssistant.turnId, 40000);
    result.firstAnswer = firstAssistant.text;
    result.firstTurnId = firstAudioStart.turnId;
    const interruptAt = Date.now();
    s.enqueuePcm('q4');
    const interrupted = await s.waitFor(e => (e.type === 'interrupted' || e.type === 'audio_clear') && e._at >= interruptAt, 15000);
    result.interruptLatencyMs = interrupted._at - interruptAt;
    result.interruptEvent = interrupted.type;
    const secondTranscript = await s.waitFor(e => e.type === 'user_transcript' && e.final && e._at >= interruptAt, 25000);
    const secondAssistant = await s.waitFor(e => e.type === 'assistant_text' && e.final && e._at >= interruptAt && e.turnId !== firstAudioStart.turnId, 40000);
    const secondAudioStart = await s.waitFor(e => e.type === 'audio_start' && e._at >= interruptAt && e.turnId === secondAssistant.turnId, 40000);
    const secondAudioEnd = await s.waitFor(e => e.type === 'audio_end' && e._at >= interruptAt && e.turnId === secondAssistant.turnId, 40000);
    result.secondTranscript = secondTranscript.text;
    result.secondAnswer = secondAssistant.text;
    result.secondLang = secondAssistant.lang;
    const pcm = s.pcmFor(secondAudioStart.turnId);
    const wavPath = join(outDir, 'barge-second-answer.wav');
    const wav = writeWav24(wavPath, pcm);
    result.audioFile = wavPath;
    result.audioBytes = pcm.length;
    result.asrCheck = await transcribeWav(wav);
    return { ...result, ...summarize(s) };
  } finally { await s.close(); }
}

async function modeEcho() {
  const s = await newSession();
  try {
    const result = { mode: 'echo' };
    s.enqueuePcm('q1');
    const transcript = await s.waitFor(e => e.type === 'user_transcript' && e.final, 20000);
    const assistant = await s.waitFor(e => e.type === 'assistant_text' && e.final, 30000);
    const audioStart = await s.waitFor(e => e.type === 'audio_start' && e.turnId === assistant.turnId, 30000);
    const echoStart = Date.now();
    result.transcript = transcript.text;
    result.answer = assistant.text;
    result.answerTurnId = audioStart.turnId;
    s.setEchoTarget((pcm24) => {
      if (Date.now() - echoStart > 30_000) return;
      s.enqueue(resample24to16(pcm24));
    });
    await s.waitFor(e => e.type === 'audio_end' && e.turnId === audioStart.turnId, 30000);
    const pcm = s.pcmFor(audioStart.turnId);
    const playbackMs = pcm.length / 48;
    await sleep(Math.min(playbackMs + 1500, 20000));
    const after = s.events.filter(e => e._at >= echoStart);
    result.audioDurationMs = Math.round(playbackMs);
    result.interruptedAfterPlayback = after.filter(e => e.type === 'interrupted' || e.type === 'audio_clear').length;
    result.assistantTurnsAfterPlayback = after.filter(e => e.type === 'assistant_text' && e.turnId !== audioStart.turnId).length;
    result.userFinalsAfterPlayback = after.filter(e => e.type === 'user_transcript' && e.final).length;
    result.ok = result.interruptedAfterPlayback === 0 && result.assistantTurnsAfterPlayback === 0;
    return { ...result, ...summarize(s) };
  } finally { await s.close(); }
}

async function modePrivacy() {
  const s = await newSession();
  try {
    const result = { mode: 'privacy' };
    s.enqueuePcm('q5');
    const transcript = await s.waitFor(e => e.type === 'user_transcript' && e.final, 20000);
    const first = await s.waitFor(e => e.type === 'assistant_text' || e.type === 'error', 45000);
    result.transcript = transcript.text;
    result.firstEvent = first.type;
    if (first.type === 'assistant_text') {
      result.answer = first.text;
      const audioStart = await s.waitFor(e => e.type === 'audio_start' && e.turnId === first.turnId, 30000).catch(() => null);
      if (audioStart) {
        await s.waitFor(e => e.type === 'audio_end' && e.turnId === first.turnId, 30000).catch(() => null);
        const pcm = s.pcmFor(audioStart.turnId);
        if (pcm.length) {
          const wavPath = join(outDir, 'privacy-answer.wav');
          result.audioFile = wavPath;
          result.audioBytes = pcm.length;
          result.asrCheck = await transcribeWav(writeWav24(wavPath, pcm));
        }
      }
    } else {
      result.error = first;
    }
    return { ...result, ...summarize(s) };
  } finally { await s.close(); }
}

async function modeGreeting() {
  const s = await newSession({ greet: true });
  try {
    const result = { mode: 'greeting' };
    const audioStart = await s.waitFor(e => e.type === 'audio_start', 15000);
    const audioEnd = await s.waitFor(e => e.type === 'audio_end' && e.turnId === audioStart.turnId, 15000);
    const pcm = s.pcmFor(audioStart.turnId);
    const wavPath = join(outDir, 'greeting.wav');
    const wav = writeWav24(wavPath, pcm);
    result.audioFile = wavPath;
    result.audioBytes = pcm.length;
    result.asrCheck = await transcribeWav(wav);
    return { ...result, ...summarize(s) };
  } finally { await s.close(); }
}

const modes = {
  normal: modeNormal, english: modeEnglish, barge: modeBarge,
  echo: modeEcho, privacy: modePrivacy, greeting: modeGreeting
};
const selected = mode === 'all' ? ['normal', 'english', 'barge', 'echo', 'privacy'] : mode.split(',');
const results = [];
const summaryPath = join(outDir, 'summary.json');
for (const name of selected) {
  const fn = modes[name];
  if (!fn) throw new Error('unknown mode ' + name);
  const started = Date.now();
  try {
    const result = await fn();
    results.push({ name, ok: true, result });
    console.log(JSON.stringify({ name, ok: true, answer: result.answer || result.secondAnswer || null, lang: result.lang || result.secondLang || null, timings: result.timings || null, asr: result.asrCheck?.text || null, interruptLatencyMs: result.interruptLatencyMs ?? null, echoOk: result.ok ?? null, ms: Date.now() - started }));
  } catch (error) {
    results.push({ name, ok: false, error: error?.message || 'error' });
    console.log(JSON.stringify({ name, ok: false, error: error?.message || 'error', ms: Date.now() - started }));
  }
  writeFileSync(summaryPath, JSON.stringify({ base, at: new Date().toISOString(), results }, null, 2), { mode: 0o600 });
}
if (results.some(r => !r.ok)) process.exitCode = 1;
