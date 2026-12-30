CREATE TABLE IF NOT EXISTS recordings (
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
);

CREATE INDEX IF NOT EXISTS idx_recordings_created ON recordings (created_at DESC);
