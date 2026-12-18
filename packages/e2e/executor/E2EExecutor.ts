import { randomUUID } from "node:crypto";
import type {
  Assertion,
  ConsoleEntry,
  LocatorTarget,
  NavigateData,
  NetworkEntry,
  ScreenshotData,
  SnapshotData,
  ToolResult,
  WaitCondition,
} from "browser";
import { CANCELLED_ERROR, TestEvaluator } from "../evaluator/TestEvaluator.ts";
import { buildTestReport, type AssertionReport, type StepReport, type TestReport } from "../report/TestReport.ts";
import { parseTestCase, type TestCase } from "../testcase/TestCase.ts";
import type { StepAction, TestStep } from "../testcase/TestStep.ts";

/** 执行器要用的浏览器工具。session.tools 能直接传进来。 */
export interface ExecutorTools {
  navigate(url: string): Promise<ToolResult<NavigateData>>;
  click(target: LocatorTarget): Promise<ToolResult>;
  fill(target: LocatorTarget, value: string): Promise<ToolResult>;
  select(target: LocatorTarget, value: string | readonly string[]): Promise<ToolResult>;
  upload(target: LocatorTarget, filePath: string): Promise<ToolResult>;
  wait(condition: WaitCondition): Promise<ToolResult>;
  snapshot(): Promise<ToolResult<SnapshotData>>;
  screenshot(): Promise<ToolResult<ScreenshotData>>;
  assert(assertion: Assertion): Promise<ToolResult>;
}

export interface E2EExecutorOptions {
  /** 调用方创建一个 BrowserContext，把 session.tools 传进来。执行器不启动浏览器。 */
  tools: ExecutorTools;
  /** 和创建会话时用同一个信号，取消才能停掉正在进行的浏览器操作。 */
  signal?: AbortSignal;
  /** fileId 换成本地路径。没提供时，上传步骤记成工具失败。 */
  resolveFile?: (fileId: string) => string | undefined;
  /** 阶段 3 起记到报告上，对应当次执行的代码版本。 */
  gitCommitSha?: string;
  collectEvidence?: () => { network: NetworkEntry[]; console: ConsoleEntry[] };
  now?: () => Date;
  createId?: () => string;
}

interface Capture {
  path?: string;
  screenshotError?: string;
}

interface ActionOutcome {
  result: ToolResult;
  domSnapshotPath?: string;
}

const idleSignal = new AbortController().signal;

/**
 * 按审核通过的用例版本执行。
 * 每步只跑一次。失败或取消就停，剩下的步骤标成跳过。
 * 前置条件和 expectedResult 给人看，这里不解释这两段文字。
 * 不改用例。能写回的定位放在报告的 resolved 里。
 */
export class E2EExecutor {
  private readonly options: E2EExecutorOptions;

  constructor(options: E2EExecutorOptions) {
    if (!options?.tools) throw new Error("缺少浏览器工具");
    if (options.gitCommitSha !== undefined && options.gitCommitSha.length === 0) {
      throw new Error("gitCommitSha 不能是空字符串");
    }
    this.options = options;
  }

  async run(input: TestCase): Promise<TestReport> {
    const parsed = parseTestCase(input);
    if (!parsed.ok) throw new Error(parsed.error);
    const testCase = parsed.data;
    if (testCase.status !== "approved") throw new Error("只能执行审核通过的用例");

    const startedAtMs = this.nowMs();
    const id = this.nextId();
    if (this.signal.aborted) {
      return this.finish(testCase, id, startedAtMs, skipRemaining(testCase.steps, 0), [], undefined, true);
    }

    const steps: StepReport[] = [];
    for (const [index, step] of testCase.steps.entries()) {
      if (this.signal.aborted) {
        return this.finish(testCase, id, startedAtMs, steps.concat(skipRemaining(testCase.steps, index)), [], undefined, true);
      }
      const current = await this.runStep(step);
      steps.push(current);
      if (this.stepCancelled(current)) {
        return this.finish(
          testCase,
          id,
          startedAtMs,
          steps.concat(skipRemaining(testCase.steps, index + 1)),
          [],
          undefined,
          true,
        );
      }
      if (current.status === "failed") {
        return this.finish(
          testCase,
          id,
          startedAtMs,
          steps.concat(skipRemaining(testCase.steps, index + 1)),
          [],
          undefined,
          false,
        );
      }
    }

    const assertions = await this.runCaseAssertions(testCase.assertions);
    return this.finish(testCase, id, startedAtMs, steps, assertions.reports, assertions.screenshot, assertions.cancelled);
  }

  private async runStep(step: TestStep): Promise<StepReport> {
    const started = this.nowMs();
    const outcome = await this.dispatch(step.action);
    const assertions = outcome.result.ok ? await this.collectAssertions(step.assertions) : [];
    const verdict = TestEvaluator.step({
      actionOk: outcome.result.ok,
      actionError: outcome.result.error,
      assertions,
    });
    // 截图失败只记在步骤上，不把已经做出的动作和断言改掉。
    const shot = await this.capture();
    const report: StepReport = {
      stepId: step.id,
      action: step.action.type,
      status: verdict.status,
      actionOk: verdict.actionOk,
      assertions,
      durationMs: Math.max(0, this.nowMs() - started),
    };
    if (verdict.assertionPassed !== undefined) report.assertionPassed = verdict.assertionPassed;
    if (verdict.error) report.error = verdict.error;
    if (shot.path) report.screenshotPath = shot.path;
    if (shot.screenshotError) report.screenshotError = shot.screenshotError;
    if (outcome.domSnapshotPath) report.domSnapshotPath = outcome.domSnapshotPath;
    if (outcome.result.resolved) report.resolved = outcome.result.resolved;
    return report;
  }

  private async collectAssertions(assertions: readonly Assertion[]): Promise<AssertionReport[]> {
    const reports: AssertionReport[] = [];
    for (const [index, assertion] of assertions.entries()) {
      if (this.signal.aborted) {
        reports.push({ index, ok: false, error: CANCELLED_ERROR, durationMs: 0 });
        return reports;
      }
      const result = await this.call(() => this.options.tools.assert(assertion));
      reports.push(toAssertionReport(index, result));
      if (!result.ok || result.passed !== true) return reports;
    }
    return reports;
  }

  private async runCaseAssertions(assertions: readonly Assertion[]): Promise<{
    reports: AssertionReport[];
    screenshot?: Capture;
    cancelled: boolean;
  }> {
    if (assertions.length === 0) return { reports: [], cancelled: this.signal.aborted };
    const reports: AssertionReport[] = [];
    for (const [index, assertion] of assertions.entries()) {
      if (this.signal.aborted) return { reports, screenshot: await this.capture(), cancelled: true };
      const result = await this.call(() => this.options.tools.assert(assertion));
      reports.push(toAssertionReport(index, result));
      const cancelled = this.signal.aborted || result.error === CANCELLED_ERROR;
      if (cancelled || !result.ok || result.passed !== true) {
        return { reports, screenshot: await this.capture(), cancelled };
      }
    }
    const screenshot = await this.capture();
    // 断言已经成立。这时截图返回取消，说明浏览器被停掉了，不能再记成通过。
    return {
      reports,
      screenshot,
      cancelled: this.signal.aborted || screenshot.screenshotError === CANCELLED_ERROR,
    };
  }

  private async dispatch(action: StepAction): Promise<ActionOutcome> {
    try {
      switch (action.type) {
        case "navigate":
          return { result: await this.options.tools.navigate(action.url) };
        case "click":
          return { result: await this.options.tools.click(action.target) };
        case "fill":
          return { result: await this.options.tools.fill(action.target, action.value) };
        case "select":
          return { result: await this.options.tools.select(action.target, action.value) };
        case "upload":
          return { result: await this.upload(action.target, action.fileId) };
        case "wait":
          return { result: await this.options.tools.wait(action.condition) };
        case "snapshot": {
          const result = await this.options.tools.snapshot();
          const path = result.ok ? result.data?.path : undefined;
          return path ? { result, domSnapshotPath: path } : { result };
        }
        default: {
          const unreachable: never = action;
          return unreachable;
        }
      }
    } catch (error) {
      return { result: toolCrash(error) };
    }
  }

  private upload(target: LocatorTarget, fileId: string): Promise<ToolResult> {
    const filePath = this.options.resolveFile?.(fileId);
    if (!filePath) return Promise.resolve({ ok: false, error: `找不到上传文件：${fileId}`, durationMs: 0 });
    return this.options.tools.upload(target, filePath);
  }

  private async call(run: () => Promise<ToolResult>): Promise<ToolResult> {
    try {
      return await run();
    } catch (error) {
      return toolCrash(error);
    }
  }

  private async capture(): Promise<Capture> {
    try {
      const result = await this.options.tools.screenshot();
      if (!result.ok) return { screenshotError: result.error || "截图失败" };
      if (!result.data?.path) return { screenshotError: "截图没有路径" };
      return { path: result.data.path };
    } catch (error) {
      return { screenshotError: error instanceof Error && error.message ? error.message : "截图失败" };
    }
  }

  private finish(
    testCase: TestCase,
    id: string,
    startedAtMs: number,
    steps: StepReport[],
    caseAssertions: AssertionReport[],
    caseScreenshot: Capture | undefined,
    cancelled: boolean,
  ): TestReport {
    const goal = TestEvaluator.goal({ cancelled, steps, caseAssertions });
    const evidence = this.evidence();
    return buildTestReport({
      id,
      projectId: testCase.projectId,
      testCaseId: testCase.id,
      testCaseVersion: testCase.version,
      gitCommitSha: this.options.gitCommitSha,
      status: goal.status,
      goalReached: goal.goalReached,
      startedAtMs,
      completedAtMs: this.nowMs(),
      steps,
      caseAssertions,
      caseScreenshotPath: caseScreenshot?.path,
      caseScreenshotError: caseScreenshot?.screenshotError,
      network: evidence.network,
      console: evidence.console,
      error: goal.status === "passed" ? undefined : goal.error,
      evidenceError: evidence.evidenceError,
    });
  }

  private evidence(): { network: NetworkEntry[]; console: ConsoleEntry[]; evidenceError?: string } {
    if (!this.options.collectEvidence) return { network: [], console: [] };
    try {
      const collected = this.options.collectEvidence();
      // 拷一份。会话日志后面还会追加，报告要停在这次执行结束时。
      return {
        network: collected.network.map((entry) => ({ ...entry })),
        console: collected.console.map((entry) => ({ ...entry })),
      };
    } catch (error) {
      return {
        network: [],
        console: [],
        evidenceError: error instanceof Error && error.message ? error.message : "证据没有收集到",
      };
    }
  }

  private stepCancelled(step: StepReport): boolean {
    if (this.signal.aborted || step.error === CANCELLED_ERROR) return true;
    return step.status !== "failed" && step.screenshotError === CANCELLED_ERROR;
  }

  private get signal(): AbortSignal {
    return this.options.signal ?? idleSignal;
  }

  private nowMs(): number {
    const date = this.options.now ? this.options.now() : new Date();
    const ms = date.getTime();
    if (Number.isNaN(ms)) throw new Error("时间不正确");
    return ms;
  }

  private nextId(): string {
    const id = this.options.createId ? this.options.createId() : randomUUID();
    if (typeof id !== "string" || id.length === 0) throw new Error("createId 必须返回非空字符串");
    return id;
  }
}

function skipRemaining(steps: readonly TestStep[], fromIndex: number): StepReport[] {
  return steps.slice(fromIndex).map((step) => ({
    stepId: step.id,
    action: step.action.type,
    status: "skipped",
    assertions: [],
    durationMs: 0,
  }));
}

function toAssertionReport(index: number, result: ToolResult): AssertionReport {
  const report: AssertionReport = {
    index,
    ok: result.ok,
    durationMs: result.durationMs > 0 && Number.isFinite(result.durationMs) ? result.durationMs : 0,
  };
  if (result.passed !== undefined) report.passed = result.passed;
  if (result.error) report.error = result.error;
  return report;
}

function toolCrash(error: unknown): ToolResult {
  const message = error instanceof Error && error.message ? error.message : "工具执行失败";
  return { ok: false, error: message, durationMs: 0 };
}
