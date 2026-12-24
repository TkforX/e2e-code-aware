CREATE TABLE IF NOT EXISTS artifacts (
  id TEXT PRIMARY KEY,
  execution_id TEXT NOT NULL,
  step_id TEXT,
  kind TEXT NOT NULL,
  path TEXT NOT NULL,
  FOREIGN KEY (execution_id) REFERENCES test_executions(id)
);
