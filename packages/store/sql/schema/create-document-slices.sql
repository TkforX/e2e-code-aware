CREATE TABLE IF NOT EXISTS document_slices (
  document_id TEXT NOT NULL,
  document_version INTEGER NOT NULL,
  position INTEGER NOT NULL,
  heading TEXT NOT NULL,
  text TEXT NOT NULL,
  start_offset INTEGER NOT NULL,
  end_offset INTEGER NOT NULL,
  PRIMARY KEY (document_id, document_version, position)
);
