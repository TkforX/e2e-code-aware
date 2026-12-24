CREATE TABLE IF NOT EXISTS step_executions (
  id TEXT PRIMARY KEY,
  execution_id TEXT NOT NULL,
  step_id TEXT NOT NULL,
  status TEXT NOT NULL,
  action_ok INTEGER,
  assertion_passed INTEGER,
  error TEXT,
  screenshot_path TEXT,
  dom_snapshot_path TEXT,
  duration_ms INTEGER NOT NULL,
  FOREIGN KEY (execution_id) REFERENCES test_executions(id)
);
