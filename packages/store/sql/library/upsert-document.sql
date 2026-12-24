INSERT INTO documents (id, project_id, name, storage_path, version, content_hash, created_at)
VALUES (@id, @projectId, @name, @storagePath, @version, @contentHash, @createdAt)
ON CONFLICT(id) DO UPDATE SET
  name = excluded.name,
  storage_path = excluded.storage_path,
  version = excluded.version,
  content_hash = excluded.content_hash;
