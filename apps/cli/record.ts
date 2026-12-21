import type { TestCase, TestReport } from "e2e";
import type { StoredArtifact, StoredCase, StoredExecution, StoredStepExecution } from "store";

/** 只留步骤身份和说明。填写值和密码留在用例文件里，不进库。 */
export function caseRecord(testCase: TestCase): StoredCase {
  return {
    id: testCase.id,
    version: testCase.version,
    projectId: testCase.projectId,
    name: testCase.name,
    status: testCase.status,
    steps: testCase.steps.map((step) => ({
      id: step.id,
      actionType: step.action.type,
      description: step.description,
    })),
  };
}

export function executionRecord(report: TestReport, reportPath: string): StoredExecution {
  const execution: StoredExecution = {
    id: report.id,
    projectId: report.projectId,
    testCaseId: report.testCaseId,
    testCaseVersion: report.testCaseVersion,
    status: report.status,
    goalReached: report.goalReached,
    startedAt: report.startedAt,
    completedAt: report.completedAt,
    durationMs: report.durationMs,
    reportPath,
    steps: report.steps.map(stepRecord),
    artifacts: artifactsOf(report),
  };
  if (report.gitCommitSha) execution.gitCommitSha = report.gitCommitSha;
  if (report.error) execution.error = report.error;
  return execution;
}

/** 浏览器没起来时没有报告。仍留下失败记录，步骤不假装跑过。 */
export function failedStartRecord(
  testCase: TestCase,
  executionId: string,
  startedAt: Date,
  error: string,
): StoredExecution {
  const completedAt = new Date();
  return {
    id: executionId,
    projectId: testCase.projectId,
    testCaseId: testCase.id,
    testCaseVersion: testCase.version,
    status: "failed",
    goalReached: false,
    startedAt: startedAt.toISOString(),
    completedAt: completedAt.toISOString(),
    durationMs: Math.max(0, completedAt.getTime() - startedAt.getTime()),
    error,
    steps: [],
    artifacts: [],
  };
}

function stepRecord(step: TestReport["steps"][number]): StoredStepExecution {
  const record: StoredStepExecution = {
    stepId: step.stepId,
    status: step.status,
    durationMs: step.durationMs,
  };
  if (step.actionOk !== undefined) record.actionOk = step.actionOk;
  if (step.assertionPassed !== undefined) record.assertionPassed = step.assertionPassed;
  if (step.error) record.error = step.error;
  if (step.screenshotPath) record.screenshotPath = step.screenshotPath;
  if (step.domSnapshotPath) record.domSnapshotPath = step.domSnapshotPath;
  return record;
}

function artifactsOf(report: TestReport): StoredArtifact[] {
  const artifacts: StoredArtifact[] = [];
  for (const step of report.steps) {
    if (step.screenshotPath) artifacts.push({ stepId: step.stepId, kind: "screenshot", path: step.screenshotPath });
    if (step.domSnapshotPath) artifacts.push({ stepId: step.stepId, kind: "snapshot", path: step.domSnapshotPath });
  }
  if (report.caseScreenshotPath) artifacts.push({ kind: "screenshot", path: report.caseScreenshotPath });
  return artifacts;
}
