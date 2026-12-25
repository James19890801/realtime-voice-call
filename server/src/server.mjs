import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash, timingSafeEqual } from 'node:crypto';
import { WebSocketServer } from 'ws';
import {
  loadConfig, loadSpeechRequest, validateRuntimeConfig, SERVICE_VERSION
} from './config.mjs';
import { issueSessionToken, verifySessionToken, newSessionId } from './session-token.mjs';
import { SlidingWindowLimiter, clientIp } from './rate-limit.mjs';
import { VoiceCallSession } from './call-session.mjs';
import { VoiceCallLiveSession } from './live-session.mjs';
import { CallMetrics } from './metrics.mjs';
import { createQcaBrain } from './qca.mjs';
import { createChatBrain } from './chat-brain.mjs';
import { createHubAuth } from './hub-auth.mjs';
import { createMiniProgramAuth } from './miniprogram-auth.mjs';
import { createIdentityContext } from './identity-context.mjs';
import { createAiproContext } from './aipro-context.mjs';
import { PersonalWikiStore } from './wiki-store.mjs';
import { createVisualPlanner } from './visual-planner.mjs';
import { createTaskCardPlanner } from './task-card-planner.mjs';
import { createMeetingSummarizer } from './meeting-summarizer.mjs';
import { extractMaterial, extractWebMaterial, supportedExtensions } from './material-reader.mjs';

const MAX_BODY_BYTES = 4096;
const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};
const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self' wss:; media-src 'self' blob:; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'";

function jsonResponse(res, status, body, extraHeaders = {}) {
  const payload = Buffer.from(JSON.stringify(body));
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': payload.length,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    ...extraHeaders
  });
  res.end(payload);
}

function safeEqual(a, b) {
  const ha = createHash('sha256').update(String(a || '')).digest();
  const hb = createHash('sha256').update(String(b || '')).digest();
  return timingSafeEqual(ha, hb);
}

async function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(Object.assign(Error('body_too_large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); }
      catch { reject(Object.assign(Error('invalid_json'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

async function serveStatic(req, res, h5Dir, pathname) {
  const rel = pathname === '/voice-call/' || pathname === '/voice-call' ? 'index.html' : pathname.slice('/voice-call/'.length);
  const safe = normalize(rel).replace(/^(\.\.(\/|\\|$))+/, '');
  if (!safe || safe.startsWith('.') || safe.includes('..')) return jsonResponse(res, 404, { error: 'not_found' });
  const full = join(h5Dir, safe);
  if (!full.startsWith(h5Dir)) return jsonResponse(res, 404, { error: 'not_found' });
  try {
    const info = await stat(full);
    if (!info.isFile() || info.size > 2 * 1024 * 1024) return jsonResponse(res, 404, { error: 'not_found' });
    const data = await readFile(full);
    res.writeHead(200, {
      'content-type': CONTENT_TYPES[extname(full)] || 'application/octet-stream',
      'content-length': data.length,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'content-security-policy': CSP,
      'permissions-policy': 'microphone=(self), camera=()'
    });
    res.end(data);
  } catch {
    jsonResponse(res, 404, { error: 'not_found' });
  }
}

export function createVoiceCallServer({
  config, deps = {}, logger = (...args) => console.error(...args), now = Date.now
} = {}) {
  if (!config) throw new Error('config_required');
  const runtimeErrors = validateRuntimeConfig(config);
  const configured = runtimeErrors.length === 0;
  let qcaBrain = deps.qcaBrain || null;
  if (!qcaBrain && configured) {
    if (config.qca?.enabled !== false) {
      try { qcaBrain = createQcaBrain(config.qca, { logger }); } catch { qcaBrain = null; }
    }
    if (!qcaBrain) {
      try { qcaBrain = createChatBrain(config, { logger }); } catch (error) { logger(JSON.stringify({ event: 'chat_brain_unavailable', code: error?.code || 'error' })); qcaBrain = null; }
    }
  }
  const hubAuth = deps.hubAuth || createHubAuth(config, { fetchImpl: deps.hubFetch });
  const miniAuth = deps.miniAuth || createMiniProgramAuth(config, { fetchImpl: deps.wxFetch, logger });
  const identityContext = deps.identityContext || createIdentityContext({ storePath: config.identityContextPath, logger, now });
  const wikiStore = deps.wikiStore !== undefined ? deps.wikiStore : new PersonalWikiStore({ path: config.identityContextPath, config, logger, now });
  const planVisual = deps.planVisual || createVisualPlanner({ config, logger, fetchImpl: deps.visualFetch });
  const planTaskCard = deps.planTaskCard || createTaskCardPlanner({ config, logger, fetchImpl: deps.taskCardFetch });
  const summarizeMeeting = deps.summarizeMeeting || createMeetingSummarizer({ config, logger, fetchImpl: deps.meetingFetch });
  const metrics = deps.metrics !== undefined ? deps.metrics : new CallMetrics({ path: config.metricsPath, logger });
  const resumeLimiter = new SlidingWindowLimiter({ limit: 120, windowMs: config.session.sessionWindowMs, now });
  const limiter = new SlidingWindowLimiter({
    limit: config.session.sessionsPerIpPerWindow,
    windowMs: config.session.sessionWindowMs,
    now
  });
  const profileLimiter = new SlidingWindowLimiter({
    limit: config.session.sessionsPerProfilePerWindow || 10,
    windowMs: config.session.sessionWindowMs,
    now
  });
  const contextLimiter = new SlidingWindowLimiter({ limit: 10, windowMs: 60_000, now });
  const sessions = new Map();
  const activeSessionCount = () => {
    let count = 0;
    for (const session of sessions.values()) if (session && !session.closed && !session.detached) count++;
    return count;
  };
  const usedNonces = new Map();
  let speechRequest = deps.speechRequest || null;
  let starting = false;
  const startedAt = now();

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      const pathname = url.pathname;
      if (pathname === '/voice-call/health' && req.method === 'GET') {
        return jsonResponse(res, 200, {
          ok: configured, service: 'aipro-voice-call', version: SERVICE_VERSION,
          time: now(), uptimeMs: now() - startedAt, activeCalls: activeSessionCount(),
          configured, errors: configured ? [] : runtimeErrors
        });
      }
      if (pathname === '/voice-call/verify' && req.method === 'POST') {
        if (!configured) return jsonResponse(res, 503, { error: 'voice_call_not_configured' });
        const ip = clientIp(req);
        if (!limiter.acquire(ip)) return jsonResponse(res, 429, { error: 'rate_limited' }, { 'retry-after': '120' });
        const body = await readJsonBody(req);
        const verified = await hubAuth.loginWithProfile({ name: body?.name, phone: body?.phone, consent: body?.consent });
        if (!verified.ok) {
          return jsonResponse(res, verified.status || 401, {
            error: verified.error || 'learning_login_failed',
            ...(verified.message ? { message: verified.message } : {}),
            ...(verified.profile?.name ? { profileName: verified.profile.name } : {}),
            ...(verified.error === 'learning_access_required' ? { enrollUrl: 'https://your-domain.example/course/enroll' } : {})
          });
        }
        return jsonResponse(res, 200, {
          ok: true,
          profile: { name: verified.profile?.name || '' }
        });
      }
      if (pathname === '/voice-call/session' && req.method === 'POST') {
        if (!configured) return jsonResponse(res, 503, { error: 'voice_call_not_configured' });
        const ip = clientIp(req);
        if (!limiter.acquire(ip)) return jsonResponse(res, 429, { error: 'rate_limited' }, { 'retry-after': '120' });
        const body = await readJsonBody(req);
        const isMini = body?.client === 'miniprogram' || typeof body?.deviceToken === 'string' || typeof body?.bindCode === 'string';
        const usesProfileLogin = isMini && (body?.phone !== undefined || body?.name !== undefined || body?.consent !== undefined);
        const auth = !isMini
          ? await hubAuth.authenticate({ req, body, ip })
          : usesProfileLogin
            ? await hubAuth.loginWithProfile({ name: body?.name, phone: body?.phone, consent: body?.consent })
            : miniAuth.authenticate({ deviceToken: body?.deviceToken, bindCode: body?.bindCode });
        if (!auth.ok) {
          const status = auth.status || 401;
          return jsonResponse(res, status, {
            error: auth.error || 'learning_login_required',
            ...(auth.message ? { message: auth.message } : {}),
            ...(auth.profile?.name ? { profileName: auth.profile.name } : {}),
            ...(auth.error === 'learning_access_required' ? { enrollUrl: 'https://your-domain.example/course/enroll' } : {})
          });
        }
        if (auth.profile?.id && !profileLimiter.acquire('profile:' + auth.profile.id)) {
          return jsonResponse(res, 429, { error: 'rate_limited' }, { 'retry-after': '120' });
        }
        if (activeSessionCount() >= config.session.maxConcurrentCalls) {
          return jsonResponse(res, 503, { error: 'too_many_calls' }, { 'retry-after': '10' });
        }
        const sessionId = newSessionId();
        const { token } = issueSessionToken(config.sessionSecret, {
          sessionId, ttlMs: config.session.tokenTtlMs, now: now(),
          profile: auth.profile
        });
        logger(JSON.stringify({
          event: 'session_issued', session: sessionId.slice(0, 12),
          client: String(body?.client || 'unknown').slice(0, 20),
          auth: usesProfileLogin ? 'miniprogram-profile' : isMini ? 'miniprogram-binding' : (auth.local ? 'loopback-code' : hubAuth.mode)
        }));
        return jsonResponse(res, 200, {
          sessionId, token,
          wsPath: '/voice-call/ws?token=' + encodeURIComponent(token),
          profile: { name: auth.profile?.name || '' },
          ...(auth.deviceToken ? { deviceToken: auth.deviceToken } : {}),
          limits: {
            maxCallMs: config.session.maxCallMs,
            maxTurns: config.session.maxTurns,
            inputSampleRate: 16000,
            outputSampleRate: 24000
          }
        });
      }
      if (pathname === '/voice-call/resume' && req.method === 'POST') {
        if (!configured) return jsonResponse(res, 503, { error: 'voice_call_not_configured' });
        const body = await readJsonBody(req);
        const sessionId = String(body?.sessionId || '');
        const claims = verifySessionToken(body?.token, config.sessionSecret, { now: 0 });
        if (!claims || claims.sid !== sessionId) return jsonResponse(res, 401, { error: 'session_resume_invalid' });
        if (!resumeLimiter.acquire('resume:' + sessionId)) return jsonResponse(res, 429, { error: 'rate_limited' }, { 'retry-after': '10' });
        const existing = sessions.get(sessionId);
        if (!existing || existing.closed) return jsonResponse(res, 404, { error: 'session_not_found' });
        const profile = { id: claims.pid || '', name: claims.pname || '', adminEligible: claims.padmin === true };
        const { token } = issueSessionToken(config.sessionSecret, {
          sessionId, ttlMs: config.session.tokenTtlMs, now: now(), profile
        });
        logger(JSON.stringify({ event: 'session_resume_issued', session: sessionId.slice(0, 12) }));
        return jsonResponse(res, 200, {
          sessionId, token,
          wsPath: '/voice-call/ws?token=' + encodeURIComponent(token),
          profile: { name: profile.name || '' },
          limits: { maxCallMs: config.session.maxCallMs, maxTurns: config.session.maxTurns, inputSampleRate: 16000, outputSampleRate: 24000 }
        });
      }
      if (pathname === '/voice-call/bind-code' && req.method === 'POST') {
        if (!configured) return jsonResponse(res, 503, { error: 'voice_call_not_configured' });
        const ip = clientIp(req);
        if (!limiter.acquire('bind:' + ip)) return jsonResponse(res, 429, { error: 'rate_limited' }, { 'retry-after': '120' });
        const body = await readJsonBody(req);
        const auth = await hubAuth.authenticate({ req, body, ip });
        if (!auth.ok) {
          const status = auth.status || 401;
          return jsonResponse(res, status, { error: auth.error || 'learning_login_required' });
        }
        const issued = miniAuth.issueBindCode(auth.profile);
        if (!issued.ok) return jsonResponse(res, issued.status || 503, { error: issued.error || 'bind_code_unavailable' });
        logger(JSON.stringify({ event: 'miniprogram_bind_code_issued', session: 'bind' }));
        return jsonResponse(res, 200, { code: issued.code, expiresAt: issued.expiresAt, profile: issued.profile });
      }
      if (pathname === '/voice-call/context' && req.method === 'POST') {
        if (!configured) return jsonResponse(res, 503, { error: 'voice_call_not_configured' });
        const body = await readJsonBody(req, 13 * 1024 * 1024);
        const claims = verifySessionToken(body?.token, config.sessionSecret, { now: 0 });
        if (!claims || !claims.sid) return jsonResponse(res, 401, { error: 'session_invalid' });
        const session = sessions.get(claims.sid);
        if (!session || session.closed) return jsonResponse(res, 404, { error: 'session_not_found' });
        if (!contextLimiter.acquire('context:' + claims.sid)) return jsonResponse(res, 429, { error: 'rate_limited' });
        let material;
        try {
          if (body.type === 'url') {
            material = await extractWebMaterial(body.url);
          } else {
            const raw = String(body.data || '');
            if (!raw) return jsonResponse(res, 400, { error: 'file_data_required', message: '没有收到文件内容' });
            const buffer = Buffer.from(raw, 'base64');
            if (!buffer.length) return jsonResponse(res, 400, { error: 'file_data_required', message: '文件是空的' });
            material = await extractMaterial({ name: body.name, mime: body.mime, buffer });
          }
        } catch (error) {
          logger(JSON.stringify({ event: 'material_failed', session: claims.sid.slice(0, 12), code: String(error?.code || 'error').slice(0, 40) }));
          return jsonResponse(res, error?.status && Number.isInteger(error.status) ? error.status : 400, { error: String(error?.code || 'material_failed').slice(0, 40), message: String(error?.message || '资料读取失败').slice(0, 120) });
        }
        const summary = session.addMaterial(material);
        logger(JSON.stringify({ event: 'material_added', session: claims.sid.slice(0, 12), kind: summary.kind, pages: summary.pages, chars: summary.chars }));
        return jsonResponse(res, 200, { ok: true, material: summary, supported: supportedExtensions() });
      }
      if (pathname === '/voice-call' || pathname.startsWith('/voice-call/')) {
        if (req.method !== 'GET' && req.method !== 'HEAD') return jsonResponse(res, 405, { error: 'method_not_allowed' });
        return await serveStatic(req, res, config.h5Dir, pathname);
      }
      return jsonResponse(res, 404, { error: 'not_found' });
    } catch (error) {
      const status = error?.status && Number.isInteger(error.status) ? error.status : 500;
      if (status >= 500) logger(JSON.stringify({ event: 'http_error', code: String(error?.code || error?.message || 'error').slice(0, 80) }));
      if (!res.headersSent) jsonResponse(res, status, { error: status === 500 ? 'internal_error' : String(error?.message || 'request_error').slice(0, 60) });
    }
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });

  function bindSessionSocket(session, ws, sessionId) {
    ws.on('message', (data, isBinary) => {
      if (session.ws !== ws) return;
      try {
        if (isBinary) session.onAudio(data);
        else session.onClientMessage(data);
      } catch (error) {
        logger(JSON.stringify({ event: 'message_error', session: sessionId.slice(0, 12), code: String(error?.code || error?.message || 'error').slice(0, 60) }));
      }
    });
    const onDrop = (reason) => {
      if (session.closed) return;
      if (session.ws && session.ws !== ws) return;
      if (sessions.get(sessionId) !== session) { try { session.close(reason); } catch {} return; }
      session.detached = true;
      session.detachedAt = now();
      if (session.ws === ws) session.ws = null;
      if (session.detachTimer) clearTimeout(session.detachTimer);
      const graceMs = Math.max(20_000, Number(config.session?.detachGraceMs || 90_000));
      session.detachTimer = setTimeout(() => {
        if (sessions.get(sessionId) === session && session.detached && !session.closed) {
          logger(JSON.stringify({ event: 'session_resume_timeout', session: sessionId.slice(0, 12), graceMs }));
          try { session.close('socket_closed'); } catch {}
          sessions.delete(sessionId);
        }
      }, graceMs);
      session.detachTimer.unref?.();
      logger(JSON.stringify({ event: 'session_detached', session: sessionId.slice(0, 12), reason, graceMs }));
    };
    ws.on('close', () => onDrop('socket_closed'));
    ws.on('error', () => onDrop('socket_error'));
  }

  wss.on('connection', async (ws, request, claims) => {
    const sessionId = claims.sid;
    const ip = request.voiceCallIp || 'unknown';
    const existing = sessions.get(sessionId);
    if (existing && !existing.closed) {
      if (existing.detachTimer) { clearTimeout(existing.detachTimer); existing.detachTimer = null; }
      const oldWs = existing.ws;
      existing.detached = false;
      existing.ws = ws;
      ws.isAlive = true;
      ws.on('pong', () => { ws.isAlive = true; });
      bindSessionSocket(existing, ws, sessionId);
      if (oldWs && oldWs !== ws) { try { oldWs.terminate(); } catch { try { oldWs.close(1000, 'replaced'); } catch {} } }
      try { existing.onResumed?.(); } catch {}
      logger(JSON.stringify({ event: 'session_resumed', session: sessionId.slice(0, 12) }));
      return;
    }
    let session;
    try {
      const profile = { id: claims.pid || '', name: claims.pname || '', adminEligible: claims.padmin === true };
      const aiproContext = deps.buildAiproContext
        ? await deps.buildAiproContext(profile)
        : createAiproContext(profile, config, identityContext);
      const runtimeConfig = { ...config, qcaBrain: deps.qcaBrain || qcaBrain, planVisual, planTaskCard, summarizeMeeting };
      const useLive = runtimeConfig.voiceEngine === 'live' && runtimeConfig.live?.enabled !== false && deps.forceCascade !== true;
      if (!useLive && !speechRequest) {
        starting = true;
        try { speechRequest = deps.speechRequest || (await loadSpeechRequest(config)).speechRequest; }
        finally { starting = false; }
      }
      const SessionClass = useLive ? VoiceCallLiveSession : VoiceCallSession;
      session = new SessionClass({
        ws, config: runtimeConfig, sessionId, ip, metrics, logger, now,
        profile, aiproContext,
        deps: {
          createAsr: deps.createAsr,
          streamTts: deps.streamTts,
          speechRequest,
          LiveWebSocket: deps.LiveWebSocket,
          loadProfileContext: async (profile) => {
            const base = deps.loadProfileContext ? await deps.loadProfileContext(profile) : identityContext.load(profile);
            const wiki = wikiStore?.buildContext(profile?.id) || '';
            return [base, wiki].filter(Boolean).join('\n\n').slice(0, 4000);
          },
          onClose: (_session, reason) => {
            sessions.delete(sessionId);
            logger(JSON.stringify({ event: 'session_closed', session: sessionId.slice(0, 12), reason, turns: _session.turnCount }));
            try {
              if (profile?.id && !['local-test', 'review-tester'].includes(profile.id) && wikiStore) {
                const transcript = Array.isArray(_session.transcript) && _session.transcript.length ? _session.transcript : _session.history;
                const conversationId = wikiStore.saveConversation({
                  profileId: profile.id,
                  sessionId,
                  engine: useLive ? 'live' : 'cascade',
                  startedAt: _session.sessionStartedAt || _session.startedAt || now(),
                  endedAt: now(),
                  transcript
                });
                if (conversationId) {
                  wikiStore.distill({ profileId: profile.id, sessionId, conversationId, transcript }).catch(() => {});
                }
              }
            } catch (error) {
              logger(JSON.stringify({ event: 'wiki_persist_failed', session: sessionId.slice(0, 12), code: String(error?.code || error?.message || 'error').slice(0, 80) }));
            }
          }
        }
      });
      session.detached = false;
      sessions.set(sessionId, session);
      bindSessionSocket(session, ws, sessionId);
      await session.start();
    } catch (error) {
      logger(JSON.stringify({ event: 'session_start_failed', session: sessionId.slice(0, 12), code: String(error?.code || error?.message || 'error').slice(0, 80) }));
      sessions.delete(sessionId);
      try { session?.close?.('start_failed'); } catch {}
      try { ws.close(1011, 'start_failed'); } catch {}
      return;
    }
  });

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.isAlive === false) { try { ws.terminate(); } catch {} continue; }
      ws.isAlive = false;
      try { ws.ping(); } catch {}
    }
    const cutoff = now();
    for (const [nonce, exp] of usedNonces) if (exp < cutoff) usedNonces.delete(nonce);
  }, 30_000);
  heartbeat.unref?.();

  server.on('upgrade', (request, socket, head) => {
    let url;
    try { url = new URL(request.url || '/', 'http://localhost'); }
    catch { socket.destroy(); return; }
    if (url.pathname !== '/voice-call/ws') { socket.destroy(); return; }
    if (!configured) {
      socket.write('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    const claims = verifySessionToken(url.searchParams.get('token'), config.sessionSecret, { now: now() });
    const existingSession = claims ? sessions.get(claims.sid) : null;
    const canResume = !!(existingSession && !existingSession.closed);
    if (!claims || (existingSession && !canResume) || (claims.n && usedNonces.has(claims.n))) {
      socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    if (!canResume && activeSessionCount() >= config.session.maxConcurrentCalls) {
      socket.write('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    if (claims.n) usedNonces.set(claims.n, claims.exp + 60_000);
    request.voiceCallIp = clientIp(request);
    wss.handleUpgrade(request, socket, head, (ws) => {
      ws.isAlive = true;
      ws.on('pong', () => { ws.isAlive = true; });
      wss.emit('connection', ws, request, claims);
    });
  });

  return {
    server, wss, sessions, metrics,
    listen() {
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(config.port, config.host, () => {
          server.off('error', reject);
          logger(JSON.stringify({
            event: 'voice_call_ready', version: SERVICE_VERSION, host: config.host, port: config.port,
            configured, speechProfile: deps.speechRequest ? 'injected' : (config.tts.speechRequestPath || 'bundled')
          }));
          resolve(server.address());
        });
      });
    },
    async close() {
      clearInterval(heartbeat);
      for (const session of sessions.values()) {
        try { session.close('server_shutdown'); } catch {}
      }
      sessions.clear();
      for (const ws of wss.clients) { try { ws.terminate(); } catch {} }
      await new Promise(resolve => wss.close(() => resolve()));
      await new Promise(resolve => server.close(() => resolve()));
      metrics?.close?.();
      wikiStore?.close?.();
      miniAuth?.close?.();
    }
  };
}

async function main() {
  const config = loadConfig();
  const errors = validateRuntimeConfig(config);
  if (errors.length) {
    // Start in a degraded mode only for health diagnostics, never accept calls.
    console.error(JSON.stringify({ event: 'voice_call_config_invalid', errors }));
  }
  const app = createVoiceCallServer({ config });
  await app.listen();
  const shutdown = async (signal) => {
    console.error(JSON.stringify({ event: 'voice_call_stopping', signal }));
    try { await app.close(); } catch {}
    process.exit(0);
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('unhandledRejection', (error) => {
    console.error(JSON.stringify({ event: 'unhandled_rejection', code: String(error?.code || error?.message || 'error').slice(0, 80) }));
  });
}

function isMainModule() {
  if (!process.argv[1]) return false;
  try { return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href; }
  catch { return false; }
}

if (isMainModule()) {
  main().catch(error => {
    console.error(JSON.stringify({ event: 'voice_call_fatal', code: String(error?.code || error?.message || 'error').slice(0, 80) }));
    process.exit(1);
  });
}
