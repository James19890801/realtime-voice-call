import { EventEmitter } from 'node:events';
import WebSocket from 'ws';

const MAX_PENDING_BYTES = 512 * 1024;

export class RealtimeAsr extends EventEmitter {
  constructor({
    url,
    apiKey,
    sampleRate = 16000,
    threshold = 0.2,
    silenceDurationMs = 450,
    prefixPaddingMs = 300,
    readyTimeoutMs = 8000,
    WebSocketImpl = WebSocket,
    logger = () => {}
  }) {
    super();
    this.url = url;
    this.apiKey = apiKey;
    this.sampleRate = sampleRate;
    this.threshold = threshold;
    this.silenceDurationMs = silenceDurationMs;
    this.prefixPaddingMs = prefixPaddingMs;
    this.readyTimeoutMs = readyTimeoutMs;
    this.WebSocketImpl = WebSocketImpl;
    this.logger = logger;
    this.ws = null;
    this.ready = false;
    this.closing = false;
    this.finished = false;
    this.pending = [];
    this.pendingBytes = 0;
    this.partialText = '';
  }

  connect() {
    if (this.ws) throw Error('asr_already_connected');
    return new Promise((resolve, reject) => {
      let settled = false;
      const done = (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        error ? reject(error) : resolve();
      };
      const timer = setTimeout(() => {
        const error = Object.assign(Error('asr_connect_timeout'), { code: 'asr_connect_timeout' });
        try { this.ws?.terminate(); } catch {}
        done(error);
      }, this.readyTimeoutMs);
      let ws;
      try {
        ws = new this.WebSocketImpl(this.url, {
          headers: {
            Authorization: 'Bearer ' + this.apiKey,
            'OpenAI-Beta': 'realtime=v1',
            'user-agent': 'voice-call/1.0'
          },
          handshakeTimeout: this.readyTimeoutMs
        });
      } catch (error) {
        done(error);
        return;
      }
      this.ws = ws;
      ws.on('open', () => {
        try {
          ws.send(JSON.stringify({
            event_id: 'evt_session_' + Date.now(),
            type: 'session.update',
            session: {
              modalities: ['text'],
              input_audio_format: 'pcm',
              sample_rate: this.sampleRate,
              turn_detection: {
                type: 'server_vad',
                threshold: this.threshold,
                prefix_padding_ms: this.prefixPaddingMs,
                silence_duration_ms: this.silenceDurationMs
              }
            }
          }));
        } catch (error) { done(error); }
      });
      ws.on('message', (raw) => {
        let event;
        try { event = JSON.parse(raw.toString()); } catch { return; }
        const type = event.type;
        if (type === 'error') {
          const message = event.error?.message || event.error?.code || 'asr_error';
          const error = Object.assign(Error(message), { code: event.error?.code || 'asr_error' });
          if (!this.ready) done(error);
          this.emit('error', error);
          return;
        }
        if (type === 'session.created') return;
        if (type === 'session.updated') {
          this.ready = true;
          this.flush();
          done();
          this.emit('ready');
          return;
        }
        if (type === 'input_audio_buffer.speech_started') {
          this.partialText = '';
          this.emit('speech_started', event);
          return;
        }
        if (type === 'conversation.item.input_audio_transcription.text') {
          const text = String(event.text || '') + String(event.stash || '');
          this.partialText = text.trim();
          this.emit('partial', { text: this.partialText, confirmed: String(event.text || ''), stash: String(event.stash || '') });
          return;
        }
        if (type === 'input_audio_buffer.speech_stopped') {
          this.emit('speech_stopped', event);
          return;
        }
        if (type === 'conversation.item.input_audio_transcription.completed') {
          const text = String(event.transcript || '').trim();
          this.partialText = '';
          this.emit('final', { text, itemId: event.item_id });
          return;
        }
        if (type === 'session.finished') {
          this.emit('finished');
        }
      });
      ws.on('unexpected-response', (_req, res) => {
        let body = '';
        res.on('data', chunk => { body += chunk; if (body.length > 2000) body = body.slice(0, 2000); });
        res.on('end', () => {
          const error = Object.assign(Error('asr_http_' + res.statusCode), { code: 'asr_http_error', status: res.statusCode });
          done(error);
        });
      });
      ws.on('error', (error) => {
        if (!this.ready) done(error);
        if (!this.closing) this.emit('error', error);
      });
      ws.on('close', (code, reason) => {
        this.ready = false;
        if (!this.closing && !this.finished) this.emit('close_unexpected', code, String(reason || ''));
      });
    });
  }

  flush() {
    if (!this.ready || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    while (this.pending.length) {
      const chunk = this.pending.shift();
      this.pendingBytes -= chunk.length;
      this.writeChunk(chunk);
    }
  }

  writeChunk(buffer) {
    try {
      this.ws.send(JSON.stringify({ type: 'input_audio_buffer.append', audio: buffer.toString('base64') }));
    } catch (error) {
      this.emit('error', error);
    }
  }

  sendAudio(buffer) {
    if (!buffer?.length || this.closing || this.finished) return;
    const chunk = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
    if (!this.ready) {
      if (this.pendingBytes + chunk.length > MAX_PENDING_BYTES) return;
      this.pending.push(chunk);
      this.pendingBytes += chunk.length;
      return;
    }
    this.writeChunk(chunk);
  }

  finish() {
    if (this.finished || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.finished = true;
    try { this.ws.send(JSON.stringify({ type: 'session.finish' })); } catch {}
  }

  close() {
    if (this.closing) return;
    this.closing = true;
    this.ready = false;
    this.pending = [];
    this.pendingBytes = 0;
    try {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.finished = true;
        this.ws.send(JSON.stringify({ type: 'session.finish' }));
      }
    } catch {}
    try { this.ws?.close(1000, 'call ended'); } catch {}
    const timer = setTimeout(() => { try { this.ws?.terminate(); } catch {} }, 1500);
    timer.unref?.();
  }
}
