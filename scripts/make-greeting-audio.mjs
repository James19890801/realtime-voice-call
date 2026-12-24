import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

const env = {};
try {
  for (const line of readFileSync(process.env.VOICE_CALL_ENV || '/etc/voice-call/voice-call.env', 'utf8').split('\n')) {
    const at = line.indexOf('=');
    if (at > 0) env[line.slice(0, at)] = line.slice(at + 1);
  }
} catch {}
const apiKey = process.env.DASHSCOPE_API_KEY || env.DASHSCOPE_API_KEY;
if (!apiKey) throw new Error('DASHSCOPE_API_KEY missing');
const outPath = process.argv[2] || '/var/lib/voice-call/greeting-audio.pcm';
const text = process.argv[3] || '嗯，在的在的，你说，我听着呢。';
const voice = process.argv[4] || 'wulong';
mkdirSync(dirname(outPath), { recursive: true, mode: 0o700 });

async function synth() {
  const response = await fetch('https://maas.qianwenaiapi.com/api/v1/services/audio/tts/SpeechSynthesizer', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30000),
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + apiKey, 'X-DashScope-SSE': 'enable' },
    body: JSON.stringify({
      model: 'qwen-audio-3.1-tts-flash',
      input: {
        text, voice, format: 'pcm', sample_rate: 24000,
        language_hints: ['zh'],
        instruction: '年轻男声，自然随意，像接电话随口回应，不要播音腔。'
      }
    })
  });
  if (!response.ok) throw new Error('tts_http_' + response.status);
  const decoder = new TextDecoder();
  let pending = '';
  const chunks = [];
  let finished = false;
  for await (const part of response.body) {
    pending += decoder.decode(part, { stream: true });
    let idx;
    while ((idx = pending.indexOf('\n')) >= 0) {
      const line = pending.slice(0, idx).trim();
      pending = pending.slice(idx + 1);
      if (!line.startsWith('data:')) continue;
      const payload = JSON.parse(line.slice(5).trim());
      if (payload.code) throw new Error('tts_code_' + payload.code);
      if (payload.output?.audio?.data) chunks.push(Buffer.from(payload.output.audio.data, 'base64'));
      if (payload.output?.finish_reason === 'stop') finished = true;
    }
  }
  if (!finished || !chunks.length) throw new Error('tts_incomplete');
  return Buffer.concat(chunks);
}

const pcm = await synth();
writeFileSync(outPath, pcm, { mode: 0o600 });
console.log(JSON.stringify({ outPath, voice, text, bytes: pcm.length, seconds: +(pcm.length / 48000).toFixed(2) }));
