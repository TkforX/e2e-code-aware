import { openSqlite } from "./sqlite.ts";

export interface StoredStep {
  id: string;
  actionType: string;
  description: string;
}

export interface StoredCase {
  id: string;
  version: number;
  projectId: string;
  name: string;
  status: string;
  steps: readonly StoredStep[];
}

export interface StoredStepExecution {
  stepId: string;
  status: "passed" | "failed" | "skipped";
  actionOk?: boolean;
  assertionPassed?: boolean;
  error?: string;
  screenshotPath?: string;
  domSnapshotPath?: string;
  durationMs: number;
}

export interface StoredArtifact {
  stepId?: string;
  kind: "screenshot" | "snapshot";
  path: string;
}

export interface StoredExecution {
  id: string;
  projectId: string;
  testCaseId: string;
  testCaseVersion: number;
  gitCommitSha?: string;
  status: "passed" | "failed" | "cancelled";
  goalReached: boolean;
  startedAt: string;
  completedAt: string;
  durationMs: number;
  error?: string;
  reportPath?: string;
  steps: readonly StoredStepExecution[];
  artifacts: readonly StoredArtifact[];
}

export interface ExecutionWrite {
  case: StoredCase;
  execution: StoredExecution;
}

export interface ExecutionStore {
  save(write: ExecutionWrite): void;
  get(executionId: string): StoredExecution | undefined;
  list(): StoredExecution[];
  close(): void;
}

/** 打开项目数据目录里的库。文件不存在就建表。 */
export function openStore(filePath: string): ExecutionStore {
  const db = openSqlite(filePath);

  const insertCase = db.prepare(`
    INSERT OR IGNORE INTO test_cases (id, version, project_id, name, status)
    VALUES (@id, @version, @projectId, @name, @status)
  `);
  const insertStep = db.prepare(`
    INSERT OR IGNORE INTO test_steps (case_id, case_version, step_id, position, action_type, description)
    VALUES (@caseId, @caseVersion, @stepId, @position, @actionType, @description)
  `);
  const insertExecution = db.prepare(`
    INSERT INTO test_executions (
      id, project_id, test_case_id, test_case_version, git_commit_sha, status, goal_reached,
      started_at, completed_at, duration_ms, error, report_path
    ) VALUES (
      @id, @projectId, @testCaseId, @testCaseVersion, @gitCommitSha, @status, @goalReached,
      @startedAt, @completedAt, @durationMs, @error, @reportPath
    )
  `);
  const insertStepExecution = db.prepare(`
    INSERT INTO step_executions (
      id, execution_id, step_id, status, action_ok, assertion_passed, error,
      screenshot_path, dom_snapshot_path, duration_ms
    ) VALUES (
      @id, @executionId, @stepId, @status, @actionOk, @assertionPassed, @error,
      @screenshotPath, @domSnapshotPath, @durationMs
    )
  `);
  const insertArtifact = db.prepare(`
    INSERT INTO artifacts (id, execution_id, step_id, kind, path)
    VALUES (@id, @executionId, @stepId, @kind, @path)
  `);
  const selectExecution = db.prepare(`SELECT * FROM test_executions WHERE id = ?`);
  const selectExecutions = db.prepare(`SELECT * FROM test_executions ORDER BY started_at DESC, rowid DESC`);
  const selectSteps = db.prepare(`SELECT * FROM step_executions WHERE execution_id = ? ORDER BY rowid`);
  const selectArtifacts = db.prepare(`SELECT * FROM artifacts WHERE execution_id = ? ORDER BY rowid`);

  const save = db.transaction((write: ExecutionWrite) => {
    const storedCase = write.case;
    insertCase.run({
      id: storedCase.id,
      version: storedCase.version,
      projectId: storedCase.projectId,
      name: storedCase.name,
      status: storedCase.status,
    });
    storedCase.steps.forEach((step, position) => {
      insertStep.run({
        caseId: storedCase.id,
        caseVersion: storedCase.version,
        stepId: step.id,
        position,
        actionType: step.actionType,
        description: step.description,
      });
    });

    const execution = write.execution;
    insertExecution.run({
      id: execution.id,
      projectId: execution.projectId,
      testCaseId: execution.testCaseId,
      testCaseVersion: execution.testCaseVersion,
      gitCommitSha: execution.gitCommitSha ?? null,
      status: execution.status,
      goalReached: execution.goalReached ? 1 : 0,
      startedAt: execution.startedAt,
      completedAt: execution.completedAt,
      durationMs: execution.durationMs,
      error: execution.error ?? null,
      reportPath: execution.reportPath ?? null,
    });
    for (const step of execution.steps) {
      insertStepExecution.run({
        id: `${execution.id}:${step.stepId}`,
        executionId: execution.id,
        stepId: step.stepId,
        status: step.status,
        actionOk: flag(step.actionOk),
        assertionPassed: flag(step.assertionPassed),
        error: step.error ?? null,
        screenshotPath: step.screenshotPath ?? null,
        domSnapshotPath: step.domSnapshotPath ?? null,
        durationMs: step.durationMs,
      });
    }
    execution.artifacts.forEach((artifact, index) => {
      insertArtifact.run({
        id: `${execution.id}:artifact:${index}`,
        executionId: execution.id,
        stepId: artifact.stepId ?? null,
        kind: artifact.kind,
        path: artifact.path,
      });
    });
  });

  return {
    save(write) {
      save(write);
    },
    get(executionId) {
      const row = selectExecution.get(executionId) as ExecutionRow | undefined;
      if (!row) return undefined;
      return loadExecution(row);
    },
    list() {
      return (selectExecutions.all() as ExecutionRow[]).map(loadExecution);
    },
    close() {
      db.close();
    },
  };

  function loadExecution(row: ExecutionRow): StoredExecution {
    const steps = (selectSteps.all(row.id) as StepRow[]).map(readStep);
    const artifacts = (selectArtifacts.all(row.id) as ArtifactRow[]).map(readArtifact);
    return readExecution(row, steps, artifacts);
  }
}

interface ExecutionRow {
  id: string;
  project_id: string;
  test_case_id: string;
  test_case_version: number;
  git_commit_sha: string | null;
  status: StoredExecution["status"];
  goal_reached: number;
  started_at: string;
  completed_at: string;
  duration_ms: number;
  error: string | null;
  report_path: string | null;
}

interface StepRow {
  step_id: string;
  status: StoredStepExecution["status"];
  action_ok: number | null;
  assertion_passed: number | null;
  error: string | null;
  screenshot_path: string | null;
  dom_snapshot_path: string | null;
  duration_ms: number;
}

interface ArtifactRow {
  step_id: string | null;
  kind: StoredArtifact["kind"];
  path: string;
}

function flag(value: boolean | undefined): number | null {
  if (value === undefined) return null;
  return value ? 1 : 0;
}

function readFlag(value: number | null): boolean | undefined {
  if (value === null) return undefined;
  return value === 1;
}

function readStep(row: StepRow): StoredStepExecution {
  const step: StoredStepExecution = {
    stepId: row.step_id,
    status: row.status,
    durationMs: row.duration_ms,
  };
  const actionOk = readFlag(row.action_ok);
  const assertionPassed = readFlag(row.assertion_passed);
  if (actionOk !== undefined) step.actionOk = actionOk;
  if (assertionPassed !== undefined) step.assertionPassed = assertionPassed;
  if (row.error) step.error = row.error;
  if (row.screenshot_path) step.screenshotPath = row.screenshot_path;
  if (row.dom_snapshot_path) step.domSnapshotPath = row.dom_snapshot_path;
  return step;
}

function readArtifact(row: ArtifactRow): StoredArtifact {
  const artifact: StoredArtifact = { kind: row.kind, path: row.path };
  if (row.step_id) artifact.stepId = row.step_id;
  return artifact;
}

function readExecution(
  row: ExecutionRow,
  steps: StoredStepExecution[],
  artifacts: StoredArtifact[],
): StoredExecution {
  const execution: StoredExecution = {
    id: row.id,
    projectId: row.project_id,
    testCaseId: row.test_case_id,
    testCaseVersion: row.test_case_version,
    status: row.status,
    goalReached: row.goal_reached === 1,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    durationMs: row.duration_ms,
    steps,
    artifacts,
  };
  if (row.git_commit_sha) execution.gitCommitSha = row.git_commit_sha;
  if (row.error) execution.error = row.error;
  if (row.report_path) execution.reportPath = row.report_path;
  return execution;
}
