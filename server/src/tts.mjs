import { speechRequest as fallbackSpeechRequest } from './voice-profile.mjs';

export function createSseJsonParser(onObject) {
  let pending = '';
  const decoder = new TextDecoder();
  return {
    push(chunk) {
      pending += decoder.decode(chunk, { stream: true });
      let newline;
      while ((newline = pending.indexOf('\n')) >= 0) {
        const line = pending.slice(0, newline).replace(/\r$/, '');
        pending = pending.slice(newline + 1);
        if (!line.startsWith('data:')) continue;
        const raw = line.slice(5).trim();
        if (!raw || raw === '[DONE]') continue;
        let obj;
        try { obj = JSON.parse(raw); } catch { throw Object.assign(Error('voice_tts_event'), { code: 'voice_tts_event' }); }
        onObject(obj);
      }
    },
    end() {
      pending += decoder.decode();
      const line = pending.replace(/\r$/, '');
      pending = '';
      if (line.startsWith('data:')) {
        const raw = line.slice(5).trim();
        if (raw && raw !== '[DONE]') {
          try { onObject(JSON.parse(raw)); } catch { throw Object.assign(Error('voice_tts_event'), { code: 'voice_tts_event' }); }
        }
      }
    }
  };
}

export async function streamTts({
  endpoint,
  apiKey,
  text,
  language,
  ownerVoice,
  speechRequest = fallbackSpeechRequest,
  signal,
  onAudio,
  timeoutMs = 45_000,
  fetchImpl = fetch,
  logger = () => {}
}) {
  if (!apiKey || !endpoint) throw Object.assign(Error('voice_tts_config'), { code: 'voice_tts_config' });
  if (signal?.aborted) throw abortError();
  let requestBody;
  try {
    requestBody = speechRequest(text, language, ownerVoice);
  } catch (error) {
    throw Object.assign(Error(error?.message || 'voice_tts_request'), { code: error?.message || 'voice_tts_request' });
  }
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => controller.abort(new Error('voice_tts_timeout')), timeoutMs);
  let finished = false;
  let bytes = 0;
  let chunks = 0;
  let aborted = false;
  try {
    const response = await fetchImpl(endpoint, {
      method: 'POST', redirect: 'error', signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + apiKey,
        'X-DashScope-SSE': 'enable'
      },
      body: JSON.stringify(requestBody)
    });
    if (response.status === 429) throw Object.assign(Error('voice_tts_busy'), { code: 'voice_tts_busy' });
    if (!response.ok) throw Object.assign(Error(response.status >= 500 ? 'voice_tts_transient' : 'voice_tts_http'), { code: 'voice_tts_http', status: response.status });
    const parser = createSseJsonParser((payload) => {
      if (payload.code) throw Object.assign(Error('voice_tts_event'), { code: 'voice_tts_event' });
      const output = payload.output;
      if (!output) return;
      if (output.audio?.data) {
        if (finished) throw Object.assign(Error('voice_tts_event'), { code: 'voice_tts_event' });
        const pcm = Buffer.from(output.audio.data, 'base64');
        if (!pcm.length) return;
        bytes += pcm.length;
        chunks++;
        if (bytes > 60_000 * 48) throw Object.assign(Error('voice_tts_limit'), { code: 'voice_tts_limit' });
        if (signal?.aborted) { aborted = true; controller.abort(); return; }
        onAudio?.(pcm, { bytes, chunks });
      }
      if (output.finish_reason === 'stop') finished = true;
    });
    for await (const chunk of response.body) {
      if (signal?.aborted) { aborted = true; controller.abort(); break; }
      parser.push(chunk);
    }
    if (!aborted) parser.end();
    if (aborted || signal?.aborted) throw abortError();
    if (!finished || !bytes) throw Object.assign(Error('voice_tts_incomplete'), { code: 'voice_tts_incomplete' });
    return { bytes, chunks, durationMs: Math.round(bytes / 48), script: text, model: requestBody.model };
  } catch (error) {
    if (signal?.aborted || aborted) throw abortError();
    if (error?.name === 'AbortError' || /voice_tts_timeout/.test(String(controller.signal.reason?.message || ''))) {
      throw Object.assign(Error('voice_tts_timeout'), { code: 'voice_tts_timeout' });
    }
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

export function abortError() {
  const error = new Error('aborted');
  error.name = 'AbortError';
  error.code = 'aborted';
  return error;
}
