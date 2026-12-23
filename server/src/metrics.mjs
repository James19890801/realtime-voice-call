import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createHash } from 'node:crypto';

export function hashShort(value) {
  return createHash('sha256').update(String(value || '')).digest('hex').slice(0, 12);
}

export class CallMetrics {
  constructor({ path, enabled = true, logger = () => {} } = {}) {
    this.enabled = enabled && !!path;
    this.db = null;
    this.logger = logger;
    if (!this.enabled) return;
    try {
      mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
      const { DatabaseSync } = requireNodeSqlite();
      this.db = new DatabaseSync(path);
      this.db.exec(`CREATE TABLE IF NOT EXISTS voice_call_turns (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_hash TEXT NOT NULL,
        turn_hash TEXT NOT NULL,
        started_at INTEGER NOT NULL,
        asr_ms INTEGER,
        qca_ms INTEGER,
        first_audio_ms INTEGER,
        total_ms INTEGER,
        lang TEXT,
        answer_chars INTEGER,
        audio_ms INTEGER,
        interrupted INTEGER DEFAULT 0,
        error TEXT
      )`);
      this.insert = this.db.prepare(`INSERT INTO voice_call_turns
        (session_hash, turn_hash, started_at, asr_ms, qca_ms, first_audio_ms, total_ms, lang, answer_chars, audio_ms, interrupted, error)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    } catch (error) {
      this.logger('metrics_init_failed ' + (error?.message || 'unknown'));
      this.db = null;
    }
  }

  record(row) {
    if (!this.db) return;
    try {
      this.insert.run(
        hashShort(row.sessionId), hashShort(row.turnId), Number(row.startedAt) || Date.now(),
        row.asrMs ?? null, row.qcaMs ?? null, row.firstAudioMs ?? null, row.totalMs ?? null,
        row.lang || null, row.answerChars ?? null, row.audioMs ?? null,
        row.interrupted ? 1 : 0, row.error || null
      );
    } catch (error) {
      this.logger('metrics_write_failed ' + (error?.message || 'unknown'));
    }
  }

  close() {
    try { this.db?.close(); } catch {}
    this.db = null;
  }
}

function requireNodeSqlite() {
  // Keep the experimental sqlite warning away from stdout logs.
  return { DatabaseSync: globalThis.__voiceCallSqlite || (globalThis.__voiceCallSqlite = createSync()) };
}

function createSync() {
  const { DatabaseSync } = process.getBuiltinModule ? process.getBuiltinModule('node:sqlite') : require('node:sqlite');
  return DatabaseSync;
}
