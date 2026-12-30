let ready: Promise<void> | null = null;

// Idempotent schema bootstrap: makes a fresh "Deploy to Cloudflare" deployment
// usable without running migrations manually. Safe to call concurrently.
export function ensureSchema(db: D1Database): Promise<void> {
  ready ??= (async () => {
    await db.batch([
      db.prepare(
        `CREATE TABLE IF NOT EXISTS recordings (
          id              TEXT PRIMARY KEY,
          title           TEXT NOT NULL,
          r2_key          TEXT NOT NULL,
          mime            TEXT NOT NULL,
          size_bytes      INTEGER NOT NULL,
          duration_s      REAL,
          language        TEXT,
          status          TEXT NOT NULL DEFAULT 'pending',
          error           TEXT,
          model_version   TEXT,
          transcript      TEXT,
          interviewee     TEXT,
          interviewee_role TEXT,
          interview_date  TEXT,
          event_name      TEXT,
          created_at      INTEGER NOT NULL,
          updated_at      INTEGER NOT NULL
        )`
      ),
      db.prepare(
        "CREATE INDEX IF NOT EXISTS idx_recordings_created ON recordings (created_at DESC)"
      ),
    ]);
  })();
  return ready;
}
