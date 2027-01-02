CREATE TABLE jobs (
  id INTEGER PRIMARY KEY,
  source TEXT NOT NULL, source_id TEXT NOT NULL, fingerprint TEXT NOT NULL,
  title TEXT NOT NULL, company TEXT NOT NULL, location TEXT NOT NULL,
  state TEXT NOT NULL, postcode TEXT NOT NULL, category TEXT NOT NULL,
  salary TEXT NOT NULL, snippet TEXT NOT NULL CHECK(length(snippet)<=180),
  redirect_url TEXT NOT NULL, lat REAL, lng REAL, posted_at TEXT,
  first_seen TEXT NOT NULL, last_seen TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('active','pending','hidden')),
  eligibility TEXT NOT NULL CHECK(eligibility IN ('eligible','maybe','not','unknown')),
  reason TEXT NOT NULL, list_date TEXT NOT NULL,
  UNIQUE(source, source_id)
);
CREATE INDEX jobs_recent ON jobs(fingerprint,last_seen DESC);
CREATE INDEX jobs_public ON jobs(status,posted_at DESC,id DESC);
CREATE INDEX jobs_expiry ON jobs(status,last_seen);

-- Preserve earlier IDs when a repost matches a recent fingerprint.
CREATE TABLE job_source_ids (
  source TEXT NOT NULL, source_id TEXT NOT NULL,
  job_id INTEGER NOT NULL REFERENCES jobs(id),
  PRIMARY KEY(source,source_id)
);

CREATE TABLE job_sync_runs (
  id INTEGER PRIMARY KEY, started_at TEXT NOT NULL, finished_at TEXT,
  trigger_type TEXT NOT NULL, reserved INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK(status IN ('running','success','failed','skipped')),
  reason TEXT
);
CREATE INDEX job_success ON job_sync_runs(status,finished_at DESC);
