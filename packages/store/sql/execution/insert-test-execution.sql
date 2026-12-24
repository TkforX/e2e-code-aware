INSERT INTO test_executions (
  id, project_id, test_case_id, test_case_version, git_commit_sha, status, goal_reached,
  started_at, completed_at, duration_ms, error, report_path
) VALUES (
  @id, @projectId, @testCaseId, @testCaseVersion, @gitCommitSha, @status, @goalReached,
  @startedAt, @completedAt, @durationMs, @error, @reportPath
);
