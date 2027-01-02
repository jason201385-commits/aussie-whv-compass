ALTER TABLE job_sync_runs ADD COLUMN rejection_counts TEXT NOT NULL DEFAULT '{}';

CREATE TABLE job_sync_debug (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  run_id INTEGER REFERENCES job_sync_runs(id) ON DELETE SET NULL,
  response_shape TEXT NOT NULL
);
