import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

function qcaFailure(code, status) {
  return Object.assign(new Error(code), { code, ...(status ? { status } : {}) });
}

const RETRYABLE = new Set([429, 500, 502, 503, 504]);
const CONTEXT_KEYS = new Set(['persona', 'rules', 'profile', 'thread', 'history']);
const ENV_KEYS = new Set(['AIPRO_BASE_URL', 'AIPRO_CAPABILITY', 'AIPRO_MESSAGE_ID']);

function checkedEnvironment(input) {
  if (input === undefined) return undefined;
  if (!input || Array.isArray(input) || typeof input !== 'object') throw qcaFailure('invalid_environment');
  const output = {};
  for (const [key, value] of Object.entries(input)) {
    if (!ENV_KEYS.has(key) || typeof value !== 'string' || value.length > 4096) throw qcaFailure('invalid_environment');
    output[key] = value;
  }
  return output;
}

function checkedContext(input) {
  if (input === undefined) return {};
  if (!input || Array.isArray(input) || typeof input !== 'object') throw qcaFailure('invalid_context');
  const output = {};
  for (const [key, value] of Object.entries(input)) {
    if (!CONTEXT_KEYS.has(key) || typeof value !== 'string' || value.length > 500_000) throw qcaFailure('unsupported_context');
    output[key] = value;
  }
  if (Buffer.byteLength(JSON.stringify(output)) > 2 * 1024 * 1024) throw qcaFailure('context_too_large');
  return output;
}

function eventText(data) {
  const value = data?.content ?? data?.message?.content ?? data?.text;
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(item => typeof item === 'string' ? item : item?.text || '').join('');
  return '';
}

function parseEvents(body) {
  const events = [];
  for (const block of String(body || '').split(/\r?\n\r?\n/)) {
    let id = '';
    let type = '';
    const dataLines = [];
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith('id:')) id = line.slice(3).trim();
      else if (line.startsWith('event:')) type = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
    }
    if (!type) continue;
    let data = {};
    if (dataLines.length) {
      try { data = JSON.parse(dataLines.join('\n')); } catch { throw qcaFailure('qoder_invalid_sse'); }
    }
    events.push({ id, type, data });
  }
  return events;
}

async function* readEventBlocks(response, maxBytes = 2 * 1024 * 1024) {
  if (!response.body) {
    const body = await response.text();
    if (Buffer.byteLength(body) > maxBytes) throw qcaFailure('qoder_response_too_large');
    for (const event of parseEvents(body)) yield event;
    return;
  }
  const decoder = new TextDecoder();
  let pending = '';
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.byteLength;
    if (bytes > maxBytes) throw qcaFailure('qoder_response_too_large');
    pending += decoder.decode(chunk, { stream: true });
    let separator = pending.search(/\r?\n\r?\n/);
    while (separator >= 0) {
      const block = pending.slice(0, separator);
      const match = pending.slice(separator).match(/^\r?\n\r?\n/);
      pending = pending.slice(separator + match[0].length);
      for (const event of parseEvents(block + '\n\n')) yield event;
      separator = pending.search(/\r?\n\r?\n/);
    }
  }
  pending += decoder.decode();
  if (pending.trim()) for (const event of parseEvents(pending + '\n\n')) yield event;
}

const cache = new Map();
async function loadModule(path, label) {
  if (!path) throw qcaFailure('qoder_' + label + '_config');
  if (!cache.has(path)) {
    try { cache.set(path, await import(pathToFileURL(path).href)); }
    catch (error) { throw qcaFailure('qoder_' + label + '_unavailable'); }
  }
  return cache.get(path);
}

export function createQcaBrain(config, { logger = () => {} } = {}) {
  const {
    agentId, environmentId, pat, runtimeModulePath, toolPolicyModulePath, promptModulePath,
    timeoutMs = 45_000, maxToolConfirmations = 8
  } = config;
  if (!/^[\w-]{1,128}$/.test(agentId || '') || !/^[\w-]{1,128}$/.test(environmentId || '') || !pat) {
    throw qcaFailure('qoder_config_required');
  }
  let runtimePromise = null;
  async function runtime() {
    if (!runtimePromise) {
      runtimePromise = (async () => {
        const mod = await loadModule(runtimeModulePath, 'runtime');
        if (typeof mod.QoderManagedRuntime !== 'function') throw qcaFailure('qoder_runtime_invalid');
        return new mod.QoderManagedRuntime({
          agentId, environmentId,
          patSupplier: async () => pat,
          timeoutMs,
          maxSseBytes: 2 * 1024 * 1024
        });
      })().catch(error => { runtimePromise = null; throw error; });
    }
    return runtimePromise;
  }
  let toolPolicyPromise = null;
  async function toolPolicy() {
    if (!toolPolicyPromise) {
      toolPolicyPromise = loadModule(toolPolicyModulePath, 'tool_policy')
        .then(mod => typeof mod.evaluateToolParameters === 'function' ? mod.evaluateToolParameters : null)
        .catch(() => null);
    }
    return toolPolicyPromise;
  }
  const snapshotTtlMs = Number(config.snapshotTtlMs || 60_000);
  let cachedSnapshot = null;
  let cachedSnapshotAt = 0;
  const sessionModelState = new Map();
  async function agentSnapshot(rt) {
    const now = Date.now();
    if (cachedSnapshot && now - cachedSnapshotAt < snapshotTtlMs) return cachedSnapshot;
    let response;
    try {
      response = await rt.request('/agents/' + encodeURIComponent(agentId), { method: 'GET' });
    } catch (error) {
      throw qcaFailure(error?.code || 'qoder_foundation_unavailable', error?.status);
    }
    let snapshot;
    try { snapshot = await response.json(); } catch { throw qcaFailure('invalid_foundation_snapshot'); }
    if (!snapshot || snapshot.id !== agentId || !Number.isInteger(snapshot.version) || snapshot.version < 1) {
      throw qcaFailure('invalid_foundation_snapshot');
    }
    cachedSnapshot = snapshot;
    cachedSnapshotAt = now;
    return snapshot;
  }
  let promptBuilderPromise = null;
  async function promptBuilder() {
    if (!promptBuilderPromise) {
      promptBuilderPromise = loadModule(promptModulePath, 'prompt')
        .then(mod => typeof mod.buildCurrentRequestPrompt === 'function' ? mod.buildCurrentRequestPrompt : (message, scoped) => {
          const blocks = Object.entries(scoped || {}).map(([k, v]) => '[' + k + ']\n' + v + '\n[/' + k + ']');
          return [...blocks, '[本轮请求]\n' + message].join('\n\n');
        });
    }
    return promptBuilderPromise;
  }

  async function patchSessionModel(rt, sessionId, { model, effort, contextWindow }) {
    const pat = await rt.patSupplier();
    const fetchImpl = rt.fetchImpl || fetch;
    const url = rt.baseUrl.replace(/\/$/, '') + '/sessions/' + encodeURIComponent(sessionId);
    const response = await fetchImpl(url, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(6000),
      headers: {
        authorization: 'Bearer ' + pat,
        'content-type': 'application/json',
        accept: 'application/json',
        'x-qoder-beta': 'session-agent-patch-2026-07-21'
      },
      body: JSON.stringify({
        agent: {
          model: {
            id: model,
            effort: effort || 'low',
            context_window: Number(contextWindow || 200_000)
          }
        }
      })
    });
    if (!response.ok) {
      const code = 'qca_fast_model_patch_http_' + response.status;
      throw Object.assign(Error(code), { code });
    }
  }

  function defaultModelFromSnapshot(snapshot) {
    const model = snapshot?.model && typeof snapshot.model === 'object' ? snapshot.model : {};
    return {
      id: model.id || 'qfmodel',
      effort: model.effort || 'medium',
      contextWindow: Number(model.context_window || 200_000)
    };
  }

  function desiredModel(snapshot, simple) {
    if (simple && config.fastEnabled !== false && config.fastModel) {
      return {
        route: 'fast',
        id: config.fastModel,
        effort: config.fastEffort || 'low',
        contextWindow: Number(config.fastContextWindow || 200_000)
      };
    }
    const base = defaultModelFromSnapshot(snapshot);
    return { route: 'deep', ...base };
  }

  async function closeSession(sessionId, { cancel = false } = {}) {
    if (!sessionId || !/^[A-Za-z0-9_-]{1,128}$/.test(sessionId)) return;
    sessionModelState.delete(sessionId);
    let rt;
    try { rt = await runtime(); } catch { return; }
    let pat;
    try { pat = await rt.patSupplier(); } catch { return; }
    const base = rt.baseUrl.replace(/\/$/, '');
    const fetchImpl = rt.fetchImpl || fetch;
    const headers = { authorization: 'Bearer ' + pat, 'content-type': 'application/json', accept: 'application/json' };
    if (cancel) {
      try {
        await fetchImpl(base + '/sessions/' + encodeURIComponent(sessionId) + '/cancel', {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(1500), headers, body: '{}'
        });
      } catch {}
    }
    try {
      await fetchImpl(base + '/sessions/' + encodeURIComponent(sessionId) + '/archive', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(1500), headers, body: '{}'
      });
    } catch {}
  }

  async function answer({ message, context, policyDigest, signal, onText, simple = false, sessionId: reusedSessionId, lastEventId: reusedLastEventId, keepSession = false, environmentVariables, toolParameterContext = undefined } = {}) {
    if (typeof message !== 'string' || !message.trim() || message.length > 16_000) throw qcaFailure('invalid_qoder_input');
    if (!/^[a-f0-9]{64}$/.test(policyDigest || '')) throw qcaFailure('invalid_qoder_input');
    if (signal?.aborted) throw abortFailure();
    const rt = await runtime();
    const scoped = checkedContext(context);
    const checkedEnv = checkedEnvironment(environmentVariables);
    const buildPrompt = await promptBuilder();
    const prompt = buildPrompt(message, scoped);
    const snapshot = await agentSnapshot(rt);
    let sessionId = reusedSessionId && /^[A-Za-z0-9_-]{1,128}$/.test(reusedSessionId)
      ? reusedSessionId : null;
    let streamCursor = sessionId && reusedLastEventId ? String(reusedLastEventId) : '';
    let createdHere = false;

    const createSession = async () => {
      const sessionResponse = await rt.request('/sessions', { body: {
        agent: { id: agentId, type: 'agent', version: snapshot.version },
        environment_id: environmentId,
        metadata: { policy_digest: policyDigest, channel: 'voice_call' },
        ...(checkedEnv ? { environment_variables: checkedEnv } : {})
      } });
      const session = await sessionResponse.json();
      const id = session.id || session.session_id;
      if (!/^[A-Za-z0-9_-]{1,128}$/.test(id || '')) throw qcaFailure('qoder_missing_session');
      sessionModelState.set(id, { ...defaultModelFromSnapshot(snapshot) });
      return id;
    };

    const ensureModel = async () => {
      const want = desiredModel(snapshot, simple);
      const current = sessionModelState.get(sessionId) || defaultModelFromSnapshot(snapshot);
      sessionModelState.set(sessionId, current);
      const unchanged = current.id === want.id && current.effort === want.effort && current.contextWindow === want.contextWindow;
      if (want.route === 'fast') {
        if (unchanged) {
          logger(JSON.stringify({ event: 'qca_session_route', route: 'fast', model: want.id, effort: want.effort, reused: !createdHere }));
          return;
        }
        try {
          await patchSessionModel(rt, sessionId, { model: want.id, effort: want.effort, contextWindow: want.contextWindow });
          sessionModelState.set(sessionId, { id: want.id, effort: want.effort, contextWindow: want.contextWindow });
          logger(JSON.stringify({ event: 'qca_session_route', route: 'fast', model: want.id, effort: want.effort, reused: !createdHere }));
        } catch (error) {
          logger(JSON.stringify({ event: 'qca_fast_model_patch_failed', code: String(error?.code || error?.message || 'error').slice(0, 80) }));
        }
        return;
      }
      if (unchanged) {
        logger(JSON.stringify({ event: 'qca_session_route', route: 'deep', model: want.id, effort: want.effort, reused: !createdHere }));
        return;
      }
      try {
        await patchSessionModel(rt, sessionId, { model: want.id, effort: want.effort, contextWindow: want.contextWindow });
        sessionModelState.set(sessionId, { id: want.id, effort: want.effort, contextWindow: want.contextWindow });
        logger(JSON.stringify({ event: 'qca_session_route', route: 'deep', model: want.id, effort: want.effort, reused: !createdHere }));
      } catch (error) {
        logger(JSON.stringify({ event: 'qca_model_restore_failed', code: String(error?.code || error?.message || 'error').slice(0, 80) }));
        throw Object.assign(qcaFailure('qca_model_restore_failed'), { resetSession: true });
      }
    };

    const runOnSession = async () => {
      if (!sessionId) {
        sessionId = await createSession();
        createdHere = true;
        streamCursor = '';
      }
      await ensureModel();
      try {
        await rt.request('/sessions/' + sessionId + '/events', { body: {
          events: [{ type: 'user.message', content: [{ type: 'text', text: prompt }] }]
        } });
      } catch (error) {
        const status = Number(error?.status || 0);
        if (!createdHere && (status === 404 || status === 410)) {
          throw Object.assign(qcaFailure('qoder_session_expired', status), { resetSession: true });
        }
        throw qcaFailure(error?.code || 'qoder_unreachable', error?.status);
      }
      const evaluate = await toolPolicy();
      let toolConfirmations = 0;
      let denied = 0;
      const denials = new Map();
      const seen = new Set();
      const messages = [];
      let lastEventId = streamCursor;
      let response;
      try {
        response = await rt.request('/sessions/' + sessionId + '/events/stream', {
          method: 'GET', accept: 'text/event-stream', lastEventId
        });
      } catch (error) {
        const status = Number(error?.status || 0);
        if (!createdHere && (status === 404 || status === 410)) {
          throw Object.assign(qcaFailure('qoder_session_expired', status), { resetSession: true });
        }
        throw qcaFailure(error?.code || 'qoder_unreachable', error?.status);
      }
      const iterator = readEventBlocks(response)[Symbol.asyncIterator]();
      let abortPromise = null;
      let cleanupAbort = () => {};
      if (signal) {
        let rejectAbort;
        abortPromise = new Promise((_, reject) => { rejectAbort = reject; });
        abortPromise.catch(() => {});
        const onAbort = () => {
          try { iterator.return?.(); } catch {}
          try { response.body?.cancel?.().catch?.(() => {}); } catch {}
          rejectAbort(abortFailure());
        };
        signal.addEventListener('abort', onAbort, { once: true });
        cleanupAbort = () => signal.removeEventListener('abort', onAbort);
      }
      try {
        while (true) {
          if (signal?.aborted) throw abortFailure();
          const next = await (abortPromise ? Promise.race([iterator.next(), abortPromise]) : iterator.next());
          if (next.done) break;
          const event = next.value;
          if (!event.id) throw qcaFailure('qoder_event_id_missing');
          if (seen.has(event.id)) continue;
          seen.add(event.id);
          lastEventId = event.id;
          if (event.type === 'agent.custom_tool_use' || event.type.includes('requires_action')) {
            throw qcaFailure('qoder_tool_not_authorized');
          }
          if (event.type === 'agent.tool_use') {
            const permission = event.data?.evaluated_permission;
            if (permission === 'ask') {
              if (++toolConfirmations > maxToolConfirmations) throw qcaFailure('qoder_tool_confirmation_limit');
              // Voice-call users have no verified WeChat identity: only the
              // policy's explicit public consultation allowlist can pass.
              const decision = evaluate
                ? evaluate(event.data, toolParameterContext)
                : { result: 'deny', deny_message: '本次语音通话不开放工具操作。' };
              if (!decision || !['allow', 'deny'].includes(decision.result)) throw qcaFailure('qoder_tool_policy_invalid');
              if (decision.result === 'deny') {
                denied++;
                const key = JSON.stringify([event.data?.name, event.data?.input]);
                denials.set(key, (denials.get(key) || 0) + 1);
              }
              await rt.request('/sessions/' + sessionId + '/events', { body: { events: [{
                type: 'user.tool_confirmation', tool_use_id: event.id, ...decision
              }] } });
              if (denied >= 3 || [...denials.values()].some(n => n >= 2)) throw qcaFailure('qoder_tool_parameters_rejected');
              continue;
            }
            if (permission === 'deny') { denied++; continue; }
            if (permission !== 'allow') throw qcaFailure('qoder_tool_not_authorized');
            continue;
          }
          if (event.type === 'agent.message') {
            const chunk = eventText(event.data);
            if (chunk) {
              messages.push(chunk);
              onText?.(chunk);
            }
          }
          if (event.type === 'session.status_idle') {
            if (event.data?.stop_reason?.type === 'requires_action' && toolConfirmations > 0) continue;
            const text = messages.join('').trim();
            if (!text) throw qcaFailure('qoder_empty_response');
            return { text, sessionId, lastEventId };
          }
        }
      } finally {
        cleanupAbort();
      }
      throw qcaFailure('qoder_stream_incomplete');
    };

    try {
      return await runOnSession();
    } catch (error) {
      if (error?.resetSession && reusedSessionId) {
        void closeSession(reusedSessionId, { cancel: true });
        throw Object.assign(qcaFailure('qoder_session_recreate_needed', error.status), { resetSession: true });
      }
      throw error;
    } finally {
      if (!keepSession && sessionId) void closeSession(sessionId);
    }
  }
  return { answer, closeSession };
}

function abortFailure() {
  const error = new Error('aborted');
  error.name = 'AbortError';
  error.code = 'aborted';
  return error;
}

export function policyDigest(parts) {
  return createHash('sha256').update(parts.join('\n\n')).digest('hex');
}
