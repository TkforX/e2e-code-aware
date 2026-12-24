INSERT INTO locator_suggestions (id, case_id, case_version, step_id, target_json, status)
VALUES (@id, @caseId, @caseVersion, @stepId, @targetJson, @status)
ON CONFLICT(id) DO UPDATE SET target_json = excluded.target_json, status = excluded.status;
