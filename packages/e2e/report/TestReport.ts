import type { ConsoleEntry, LocatorTarget, NetworkEntry } from "browser";
import type { StepAction } from "../testcase/TestStep.ts";

export interface AssertionReport {
  index: number;
  ok: boolean;
  passed?: boolean;
  error?: string;
  durationMs: number;
}

export interface StepReport {
  stepId: string;
  action: StepAction["type"];
  status: "passed" | "failed" | "skipped";
  /** 动作有没有做完。跳过的步骤没有这项。 */
  actionOk?: boolean;
  /**
   * 这一步的断言是否成立。
   * 没有断言、动作没做完、断言工具没跑完时都不写。
   */
  assertionPassed?: boolean;
  error?: string;
  assertions: AssertionReport[];
  screenshotPath?: string;
  screenshotError?: string;
  domSnapshotPath?: string;
  /** 这次能写回用例的定位，不含 ref。执行器不改用例本身。 */
  resolved?: LocatorTarget;
  durationMs: number;
}

export interface TestReport {
  id: string;
  projectId: string;
  testCaseId: string;
  testCaseVersion: number;
  /** 阶段 3 起对应该次执行的代码版本。 */
  gitCommitSha?: string;
  status: "passed" | "failed" | "cancelled";
  /** 与 status 为 passed 同时成立。和步骤上的 actionOk、assertionPassed 对着看。 */
  goalReached: boolean;
  startedAt: string;
  completedAt: string;
  durationMs: number;
  /** 只数步骤。用例级断言失败时，步骤仍可能全是 passed。 */
  summary: {
    passed: number;
    failed: number;
    skipped: number;
  };
  steps: StepReport[];
  caseAssertions: AssertionReport[];
  caseScreenshotPath?: string;
  caseScreenshotError?: string;
  network: NetworkEntry[];
  console: ConsoleEntry[];
  error?: string;
  /** 日志没收集到。不因此推翻已经成立的断言。 */
  evidenceError?: string;
}

export interface TestReportDraft {
  id: string;
  projectId: string;
  testCaseId: string;
  testCaseVersion: number;
  gitCommitSha?: string;
  status: TestReport["status"];
  goalReached: boolean;
  startedAtMs: number;
  completedAtMs: number;
  steps: StepReport[];
  caseAssertions: AssertionReport[];
  caseScreenshotPath?: string;
  caseScreenshotError?: string;
  network: NetworkEntry[];
  console: ConsoleEntry[];
  error?: string;
  evidenceError?: string;
}

export function buildTestReport(draft: TestReportDraft): TestReport {
  if ((draft.status === "passed") !== draft.goalReached) throw new Error("报告状态和目标结果不一致");
  const report: TestReport = {
    id: draft.id,
    projectId: draft.projectId,
    testCaseId: draft.testCaseId,
    testCaseVersion: draft.testCaseVersion,
    status: draft.status,
    goalReached: draft.goalReached,
    startedAt: iso(draft.startedAtMs),
    completedAt: iso(draft.completedAtMs),
    durationMs: Math.max(0, draft.completedAtMs - draft.startedAtMs),
    summary: {
      passed: draft.steps.filter((step) => step.status === "passed").length,
      failed: draft.steps.filter((step) => step.status === "failed").length,
      skipped: draft.steps.filter((step) => step.status === "skipped").length,
    },
    steps: draft.steps,
    caseAssertions: draft.caseAssertions,
    network: draft.network,
    console: draft.console,
  };
  if (draft.gitCommitSha) report.gitCommitSha = draft.gitCommitSha;
  if (draft.caseScreenshotPath) report.caseScreenshotPath = draft.caseScreenshotPath;
  if (draft.caseScreenshotError) report.caseScreenshotError = draft.caseScreenshotError;
  if (draft.error) report.error = draft.error;
  if (draft.evidenceError) report.evidenceError = draft.evidenceError;
  return report;
}

function iso(ms: number): string {
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) throw new Error("时间不正确");
  return date.toISOString();
}
