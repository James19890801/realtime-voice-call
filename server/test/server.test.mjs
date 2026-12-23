import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { createVoiceCallServer } from '../src/server.mjs';
import { FakeAsr, sessionConfig, fakeStreamTtsFactory, sleep } from './helpers.mjs';

const h5Dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'h5');

function serverConfig(overrides = {}) {
  return {
    ...sessionConfig({
      host: '127.0.0.1', port: 0,
      accessCode: '123456', sessionSecret: 's'.repeat(40),
      auth: { required: false, hubBaseUrl: 'http://127.0.0.1:8910', requireLearningAccess: true, allowAccessCodeLoopback: true },
      qca: { agentId: 'agent_test', environmentId: 'env_test', pat: 'pat' },
      asr: { url: 'wss://example.invalid', apiKey: 'k', sampleRate: 16000 },
      tts: { endpoint: 'https://example.invalid/tts', apiKey: 'k', ownerVoice: 'voice_test', timeoutMs: 5000 },
      h5Dir, metricsPath: ''
    }),
    ...overrides
  };
}

test('http server issues session tokens, guards access and serves H5', async () => {
  const asrInstances = [];
  let turns = 0;
  const app = createVoiceCallServer({
    config: serverConfig(),
    logger: () => {},
    deps: {
      createAsr: () => { const asr = new FakeAsr(); asrInstances.push(asr); return asr; },
      streamTts: fakeStreamTtsFactory({ chunks: 1 }),
      speechRequest: () => ({ model: 'stub', input: {} }),
      qcaBrain: { answer: async () => ({ text: `回答${++turns}。` }) },
      metrics: { record() {}, close() {} }
    }
  });
  const address = await app.listen();
  const base = `http://127.0.0.1:${address.port}`;
  try {
    const health = await (await fetch(base + '/voice-call/health')).json();
    assert.equal(health.ok, true);
    assert.equal(health.configured, true);

    const page = await fetch(base + '/voice-call/');
    assert.equal(page.status, 200);
    const pageText = await page.text();
    assert.match(pageText, /与小詹对话/);
    assert.match(pageText, /AI流程解决方案顾问/);
    assert.match(page.headers.get('permissions-policy') || '', /microphone/);

    const bad = await fetch(base + '/voice-call/session', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: 'wrong' })
    });
    assert.equal(bad.status, 401);

    const good = await fetch(base + '/voice-call/session', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: '123456', client: 'test' })
    });
    assert.equal(good.status, 200);
    const session = await good.json();
    assert.match(session.token, /\./);

    const ws = new WebSocket(`ws://127.0.0.1:${address.port}${session.wsPath}`);
    const events = [];
    const binary = [];
    await new Promise((resolve, reject) => {
      ws.on('open', () => ws.send(JSON.stringify({ type: 'start', greet: false })));
      ws.on('message', (data, isBinary) => {
        if (isBinary) binary.push(data.length);
        else events.push(JSON.parse(data.toString()));
      });
      ws.on('error', reject);
      setTimeout(resolve, 300);
    });
    assert.ok(events.some(e => e.type === 'ready'));
    assert.equal(asrInstances.length, 1);
    asrInstances[0].emit('final', { text: '你好' });
    for (let i = 0; i < 100 && !events.some(e => e.type === 'audio_end'); i++) await sleep(20);
    assert.ok(events.some(e => e.type === 'assistant_text' && e.text === '回答1。'));
    assert.ok(binary.length >= 1);
    assert.ok(events.some(e => e.type === 'audio_end'));
    ws.close();
    await sleep(100);
    // token replay must be rejected
    const replay = new WebSocket(`ws://127.0.0.1:${address.port}${session.wsPath}`);
    const outcome = await new Promise(resolve => {
      replay.on('open', () => resolve('open'));
      replay.on('error', () => resolve('error'));
      setTimeout(() => resolve('timeout'), 500);
    });
    assert.equal(outcome, 'error');
  } finally {
    await app.close();
  }
});

test('mini-program profile login creates a voice session through hub-paid membership', async () => {
  const calls = [];
  const app = createVoiceCallServer({
    config: serverConfig({
      auth: { required: true, hubBaseUrl: 'http://hub.test', requireLearningAccess: true, allowAccessCodeLoopback: true, timeoutMs: 1000 }
    }),
    logger: () => {},
    deps: {
      metrics: { record() {}, close() {} },
      hubFetch: async (url, options) => {
        calls.push({ url, options });
        if (url.endsWith('/api/profile')) {
          return new Response(JSON.stringify({ profile: { id: 'p-9', name: '王五' } }), {
            status: 200,
            headers: { 'set-cookie': 'ais_session=' + 'e'.repeat(64) + '; Path=/; HttpOnly; Secure' }
          });
        }
        if (url.endsWith('/api/me')) {
          return new Response(JSON.stringify({ profile: { id: 'p-9', name: '王五', adminEligible: false } }), { status: 200 });
        }
        if (url.endsWith('/api/learning/access')) {
          return new Response(JSON.stringify({ tier: 'paid', canRead: true, canEdit: false }), { status: 200 });
        }
        throw new Error('unexpected ' + url);
      }
    }
  });
  const address = await app.listen();
  const base = `http://127.0.0.1:${address.port}`;
  try {
    const response = await fetch(base + '/voice-call/session', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ client: 'miniprogram', name: '王五', phone: '13800138002', consent: true })
    });
    assert.equal(response.status, 200);
    const session = await response.json();
    assert.match(session.token, /\./);
    assert.equal(session.profile.name, '王五');
    assert.equal(calls.some(c => c.url.endsWith('/api/learning/access')), true);

    const verify = await fetch(base + '/voice-call/verify', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ client: 'miniprogram', name: '王五', phone: '13800138002', consent: true })
    });
    assert.equal(verify.status, 200);
    const verified = await verify.json();
    assert.equal(verified.ok, true);
    assert.equal(verified.profile.name, '王五');
  } finally {
    await app.close();
  }
});

test('missing runtime configuration keeps service closed', async () => {
  const app = createVoiceCallServer({
    config: { ...serverConfig(), accessCode: '', sessionSecret: '' },
    logger: () => {},
    deps: { metrics: { record() {}, close() {} } }
  });
  const address = await app.listen();
  try {
    const health = await (await fetch(`http://127.0.0.1:${address.port}/voice-call/health`)).json();
    assert.equal(health.ok, false);
    assert.ok(health.errors.includes('access_code_not_configured'));
    const response = await fetch(`http://127.0.0.1:${address.port}/voice-call/session`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: 'x' })
    });
    assert.equal(response.status, 503);
  } finally {
    await app.close();
  }
});

test('metrics sqlite records turns when path is configured', async () => {
  const { CallMetrics } = await import('../src/metrics.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'voice-call-metrics-'));
  try {
    const metrics = new CallMetrics({ path: join(dir, 'metrics.sqlite') });
    metrics.record({ sessionId: 's1', turnId: 't1', startedAt: Date.now(), qcaMs: 100, firstAudioMs: 200, totalMs: 500, lang: 'zh', answerChars: 10, audioMs: 300, interrupted: false });
    metrics.close();
    const { DatabaseSync } = await import('node:sqlite');
    const db = new DatabaseSync(join(dir, 'metrics.sqlite'), { readOnly: true });
    const row = db.prepare('select lang, answer_chars, audio_ms from voice_call_turns').get();
    db.close();
    assert.equal(row.lang, 'zh');
    assert.equal(row.answer_chars, 10);
    assert.equal(row.audio_ms, 300);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
