CREATE TABLE IF NOT EXISTS locator_suggestions (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL,
  case_version INTEGER NOT NULL,
  step_id TEXT NOT NULL,
  target_json TEXT NOT NULL,
  status TEXT NOT NULL
);
