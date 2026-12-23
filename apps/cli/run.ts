import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { BrowserSession, BrowserSessionOptions } from "browser";
import { E2EExecutor, TestEvaluator, parseTestCase } from "e2e";
import type { FailureExplanation, TestCase, TestReport } from "e2e";
import { openLibrary, openStore, type ExecutionStore } from "store";
import { injectSecrets } from "./secrets.ts";
import { caseRecord, executionRecord, failedStartRecord } from "./record.ts";

export interface RunConfig {
  dataDir: string;
  baseURL?: string;
  ignoreHTTPSErrors: boolean;
  headless: boolean;
  storageState?: string;
  timeoutMs?: number;
  files: ReadonlyMap<string, string>;
  signal?: AbortSignal;
}

export interface CaseRun {
  name: string;
  report: TestReport;
  reportPath: string;
  explanation?: FailureExplanation;
}

export interface RunResult {
  exitCode: 0 | 1;
  runs: CaseRun[];
  errors: string[];
}

export interface RunDeps {
  createSession: (options: BrowserSessionOptions) => Promise<BrowserSession>;
  createId?: () => string;
}

/** 一个文件是一条用例。目录只读这一层的 json，不进子目录。 */
export async function loadCases(target: string): Promise<TestCase[]> {
  let info;
  try {
    info = await stat(target);
  } catch (error) {
    if (isEnoent(error)) throw new Error(`找不到用例：${target}`);
    throw error;
  }
  if (info.isDirectory()) return loadDirectory(target);
  if (info.isFile()) return [await loadFile(target)];
  throw new Error(`找不到用例：${target}`);
}

/**
 * 每条用例单独开一个浏览器上下文，跑完就关掉。
 * 一条失败继续跑后面的，退出码看全部结果。
 * 超时放在会话上，和浏览器工具用同一份。
 */
export async function runCases(
  cases: readonly TestCase[],
  config: RunConfig,
  deps: RunDeps,
): Promise<RunResult> {
  const blocked = cases.find((testCase) => testCase.status !== "approved");
  if (blocked) throw new Error(`只能执行审核通过的用例：${blocked.name}`);
  await assertLocalFiles(config);

  const runs: CaseRun[] = [];
  const errors: string[] = [];
  // 一次 run 共用一个库。用例之间不反复开关文件。
  const store = openStore(join(config.dataDir, "e2e.sqlite"));
  try {
    for (const testCase of cases) {
      if (config.signal?.aborted) {
        errors.push("操作已取消");
        break;
      }
      const outcome = await runOne(testCase, config, deps, store);
      if (outcome.run) runs.push(outcome.run);
      if (outcome.error) errors.push(outcome.error);
    }
  } finally {
    store.close();
  }

  const failed = runs.some((item) => item.report.status !== "passed") || errors.length > 0;
  return { exitCode: failed ? 1 : 0, runs, errors };
}

async function runOne(
  testCase: TestCase,
  config: RunConfig,
  deps: RunDeps,
  store: ExecutionStore,
): Promise<{ run?: CaseRun; error?: string }> {
  const executionId = deps.createId ? deps.createId() : randomUUID();
  if (!isExecutionId(executionId)) return { error: `${testCase.name}：执行 id 无效` };

  const startedAt = new Date();
  const artifactDir = join(config.dataDir, "artifacts", executionId);
  let session: BrowserSession | undefined;
  try {
    const executable = await injectSecrets(testCase, config.dataDir, process.env);
    session = await deps.createSession({
      artifactDir,
      signal: config.signal,
      headless: config.headless,
      baseURL: config.baseURL,
      ignoreHTTPSErrors: config.ignoreHTTPSErrors,
      storageState: config.storageState,
      timeoutMs: config.timeoutMs,
    });
    const executor = new E2EExecutor({
      tools: session.tools,
      signal: config.signal,
      resolveFile: (fileId) => config.files.get(fileId),
      collectEvidence: () => ({ network: session?.networkLog() ?? [], console: session?.consoleLog() ?? [] }),
      createId: () => executionId,
    });
    const report = await executor.run(executable);
    const reportPath = join(config.dataDir, "reports", `${executionId}.json`);
    await mkdir(join(config.dataDir, "reports"), { recursive: true });
    await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
    const explanation = TestEvaluator.failure(report);
    const run = { name: testCase.name, report, reportPath, ...(explanation ? { explanation } : {}) };
    const writeError = saveRecord(store, testCase, executionRecord(report, reportPath));
    if (writeError) return { run, error: `${testCase.name}：执行记录没有写入：${writeError}` };
    saveSuggestions(config.dataDir, testCase, report);
    return { run };
  } catch (error) {
    const message = error instanceof Error && error.message ? error.message : "执行失败";
    const writeError = saveRecord(store, testCase, failedStartRecord(testCase, executionId, startedAt, message));
    if (writeError) return { error: `${testCase.name}：${message}；执行记录没有写入：${writeError}` };
    return { error: `${testCase.name}：${message}` };
  } finally {
    await session?.close();
  }
}

/** 建议先记下。已通过的用例要等人确认后才开新版本。 */
function saveSuggestions(dataDir: string, testCase: TestCase, report: TestReport): void {
  const library = openLibrary(join(dataDir, "e2e.sqlite"));
  try {
    for (const step of report.steps) {
      if (step.status !== "passed" || !step.resolved) continue;
      library.saveSuggestion({
        id: `${testCase.id}:${testCase.version}:${step.stepId}`,
        caseId: testCase.id,
        caseVersion: testCase.version,
        stepId: step.stepId,
        target: step.resolved,
        status: "pending",
      });
    }
  } finally {
    library.close();
  }
}

function saveRecord(store: ExecutionStore, testCase: TestCase, execution: ReturnType<typeof failedStartRecord>): string | undefined {
  try {
    store.save({ case: caseRecord(testCase), execution });
    return undefined;
  } catch (error) {
    return error instanceof Error && error.message ? error.message : "写入失败";
  }
}

async function loadDirectory(directory: string): Promise<TestCase[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
    .map((entry) => entry.name)
    .sort();
  if (files.length === 0) throw new Error(`这个目录里没有用例：${directory}`);
  const cases: TestCase[] = [];
  for (const name of files) cases.push(await loadFile(join(directory, name)));
  return cases;
}

async function loadFile(filePath: string): Promise<TestCase> {
  const text = await readFile(filePath, "utf8");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`${filePath} 不是合法的 JSON`);
  }
  const parsed = parseTestCase(json);
  if (!parsed.ok) throw new Error(`${filePath}：${parsed.error}`);
  return parsed.data;
}

async function assertLocalFiles(config: RunConfig): Promise<void> {
  if (config.storageState) await assertFile(config.storageState, `找不到登录状态文件：${config.storageState}`);
  for (const [id, filePath] of config.files) {
    await assertFile(filePath, `找不到上传文件：${id}`);
  }
}

async function assertFile(filePath: string, missing: string): Promise<void> {
  try {
    const info = await stat(filePath);
    if (!info.isFile()) throw new Error(missing);
  } catch (error) {
    if (isEnoent(error)) throw new Error(missing);
    throw error;
  }
}

function isExecutionId(id: unknown): id is string {
  return typeof id === "string" && id.length > 0 && !id.includes("/") && !id.includes("\\") && !id.includes("..");
}

function isEnoent(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

export function resolveRunPaths(cwd: string, options: { dataDir: string; files: ReadonlyMap<string, string>; storageState?: string }): {
  dataDir: string;
  files: Map<string, string>;
  storageState?: string;
} {
  return {
    dataDir: resolve(cwd, options.dataDir),
    files: new Map([...options.files].map(([id, filePath]) => [id, resolve(cwd, filePath)])),
    storageState: options.storageState ? resolve(cwd, options.storageState) : undefined,
  };
}
