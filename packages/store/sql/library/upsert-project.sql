INSERT INTO projects (id, name, base_url, login_method, storage_state_path, updated_at)
VALUES (@id, @name, @baseUrl, @loginMethod, @storageStatePath, @updatedAt)
ON CONFLICT(id) DO UPDATE SET
  name = excluded.name,
  base_url = excluded.base_url,
  login_method = excluded.login_method,
  storage_state_path = excluded.storage_state_path,
  updated_at = excluded.updated_at;
