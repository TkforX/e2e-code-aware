INSERT OR IGNORE INTO test_steps (case_id, case_version, step_id, position, action_type, description)
VALUES (@caseId, @caseVersion, @stepId, @position, @actionType, @description);
