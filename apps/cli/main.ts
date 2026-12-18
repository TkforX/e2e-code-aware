import { resolve } from "node:path";
import type { BrowserSession, BrowserSessionOptions } from "browser";
import { helpText, parseArgs, type RunOptions } from "./args.ts";
import { loadCases, resolveRunPaths, runCases, type CaseRun, type RunResult } from "./run.ts";

export interface CliIO {
  log(message: string): void;
  error(message: string): void;
}

export interface CliDeps {
  cwd: string;
  createSession: (options: BrowserSessionOptions) => Promise<BrowserSession>;
  createId?: () => string;
  signal?: AbortSignal;
}

const FAILURE_LAYER = {
  action: "动作没做完",
  assertion: "断言不成立",
  cancelled: "已取消",
  missing_assertion: "没有断言",
} as const;

export async function execute(argv: readonly string[], io: CliIO, deps: CliDeps): Promise<number> {
  const command = parseArgs(argv);
  if (command.type === "help") {
    io.log(helpText(command.topic));
    return 0;
  }
  if (command.type === "error") {
    io.error(command.message);
    return 1;
  }

  try {
    const result = await runCommand(command.options, deps);
    for (const run of result.runs) io.log(formatRun(run));
    for (const message of result.errors) io.error(message);
    return result.exitCode;
  } catch (error) {
    io.error(error instanceof Error && error.message ? error.message : "执行失败");
    return 1;
  }
}

export function formatRun(run: CaseRun): string {
  const lines = [`${run.name}  ${run.report.status}  ${run.report.durationMs}ms`, `  报告  ${run.reportPath}`];
  if (run.explanation) {
    const step = run.explanation.stepId ? `  ${run.explanation.stepId}` : "";
    lines.splice(1, 0, `  ${FAILURE_LAYER[run.explanation.layer]}${step}  ${run.explanation.message}`);
  }
  return lines.join("\n");
}

async function runCommand(options: RunOptions, deps: CliDeps): Promise<RunResult> {
  const paths = resolveRunPaths(deps.cwd, options);
  const cases = await loadCases(resolve(deps.cwd, options.casePath));
  return runCases(
    cases,
    {
      dataDir: paths.dataDir,
      baseURL: options.baseURL,
      ignoreHTTPSErrors: options.ignoreHTTPSErrors,
      headless: options.headless,
      storageState: paths.storageState,
      timeoutMs: options.timeoutMs,
      files: paths.files,
      signal: deps.signal,
    },
    deps,
  );
}
