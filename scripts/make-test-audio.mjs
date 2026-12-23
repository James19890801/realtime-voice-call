import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const env = {};
try {
  for (const line of readFileSync(process.env.VOICE_CALL_ENV || '/etc/voice-call/voice-call.env', 'utf8').split('\n')) {
    const at = line.indexOf('=');
    if (at > 0) env[line.slice(0, at)] = line.slice(at + 1);
  }
} catch {}
const apiKey = process.env.DASHSCOPE_API_KEY || env.DASHSCOPE_API_KEY;
if (!apiKey) throw new Error('DASHSCOPE_API_KEY missing');
const outDir = process.argv[2] || '/var/lib/voice-call/test-audio';
mkdirSync(outDir, { recursive: true, mode: 0o700 });

const items = [
  ['q1', 'zh', '你好，请用一句话介绍一下你自己。'],
  ['q2', 'zh', '接下来用英语跟我打个招呼。'],
  ['q3', 'zh', '请详细讲讲企业流程管理应该从哪里入手，分几个步骤。'],
  ['q4', 'zh', '等一下，先别讲了，用粤语跟我说一句你好。'],
  ['q5', 'zh', '帮我查一下现在报名有多少人。']
];

async function synth(text) {
  const response = await fetch('https://maas.qianwenaiapi.com/api/v1/services/audio/tts/SpeechSynthesizer', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30000),
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + apiKey, 'X-DashScope-SSE': 'enable' },
    body: JSON.stringify({
      model: 'qwen-audio-3.1-tts-flash',
      input: {
        text, voice: 'xunanchuan_v3.1', format: 'pcm', sample_rate: 24000,
        language_hints: ['zh'],
        instruction: '正常语速说清楚，像打电话提问一样自然，不要播音腔。'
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

for (const [name, lang, text] of items) {
  const pcm24 = await synth(text);
  const pcm16 = resample24to16(pcm24);
  writeFileSync(join(outDir, name + '.pcm'), pcm16, { mode: 0o600 });
  console.log(JSON.stringify({ name, text, pcm24Bytes: pcm24.length, pcm16Bytes: pcm16.length, seconds: +(pcm16.length / 32000).toFixed(2) }));
}
