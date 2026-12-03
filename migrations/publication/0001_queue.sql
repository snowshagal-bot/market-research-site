CREATE TABLE IF NOT EXISTS publication_jobs (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  operation TEXT NOT NULL CHECK(operation IN ('publish','manage')),
  content_type TEXT NOT NULL,
  admission_sha TEXT NOT NULL,
  created INTEGER NOT NULL,
  flag TEXT NOT NULL CHECK(flag IN ('uploading','queued','working','committed','deployed','failed')),
  next_attempt INTEGER NOT NULL,
  lease TEXT,
  lease_until INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  chunks INTEGER NOT NULL DEFAULT 0,
  parent_sha TEXT,
  candidate_sha TEXT,
  result TEXT,
  review TEXT,
  approval TEXT,
  finished_at INTEGER,
  failure TEXT
);
CREATE INDEX IF NOT EXISTS publication_jobs_ready ON publication_jobs(flag, next_attempt, created);
CREATE TABLE IF NOT EXISTS publication_chunks (
  id TEXT NOT NULL REFERENCES publication_jobs(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  bytes BLOB NOT NULL,
  PRIMARY KEY(id, seq)
);
