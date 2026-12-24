INSERT INTO step_executions (
  id, execution_id, step_id, status, action_ok, assertion_passed, error,
  screenshot_path, dom_snapshot_path, duration_ms
) VALUES (
  @id, @executionId, @stepId, @status, @actionOk, @assertionPassed, @error,
  @screenshotPath, @domSnapshotPath, @durationMs
);
