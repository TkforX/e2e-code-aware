/** 阶段 1 只记用例、步骤、执行和产物。填写值和密码不进这些表。 */
export const schemaSql = `
CREATE TABLE IF NOT EXISTS test_cases (
  id TEXT NOT NULL,
  version INTEGER NOT NULL,
  project_id TEXT NOT NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL,
  PRIMARY KEY (id, version)
);

CREATE TABLE IF NOT EXISTS test_steps (
  case_id TEXT NOT NULL,
  case_version INTEGER NOT NULL,
  step_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  action_type TEXT NOT NULL,
  description TEXT NOT NULL,
  PRIMARY KEY (case_id, case_version, step_id),
  FOREIGN KEY (case_id, case_version) REFERENCES test_cases(id, version)
);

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

CREATE TABLE IF NOT EXISTS artifacts (
  id TEXT PRIMARY KEY,
  execution_id TEXT NOT NULL,
  step_id TEXT,
  kind TEXT NOT NULL,
  path TEXT NOT NULL,
  FOREIGN KEY (execution_id) REFERENCES test_executions(id)
);
`;
