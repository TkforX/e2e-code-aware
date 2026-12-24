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
