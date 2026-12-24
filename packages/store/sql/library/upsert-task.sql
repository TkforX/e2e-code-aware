INSERT INTO tasks (id, project_id, status, updated_at)
VALUES (@id, @projectId, @status, @updatedAt)
ON CONFLICT(id) DO UPDATE SET status = excluded.status, updated_at = excluded.updated_at;
