CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  base_url TEXT NOT NULL,
  login_method TEXT NOT NULL,
  storage_state_path TEXT,
  updated_at TEXT NOT NULL
);
