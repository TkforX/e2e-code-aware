CREATE TABLE IF NOT EXISTS test_executions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  test_case_id TEXT NOT NULL,
  test_case_version INTEGER NOT NULL,
  git_commit_sha TEXT,
  status TEXT NOT NULL,
  goal_reached INTEGER NOT NULL,
  started_at TEXT NOT NULL,
  completed_at TEXT NOT NULL,
  duration_ms INTEGER NOT NULL,
  error TEXT,
  report_path TEXT,
  FOREIGN KEY (test_case_id, test_case_version) REFERENCES test_cases(id, version)
);
