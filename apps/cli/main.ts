import { resolve } from "node:path";
import type { BrowserSession, BrowserSessionOptions } from "browser";
import { helpText, parseArgs, type RunOptions } from "./args.ts";
import { loadProjectEnv, missingModelEnv, modelConfigError } from "./env.ts";
import { createPageJudge } from "./judge.ts";
import { readProject } from "./project.ts";
import { loadCases, resolveRunPaths, runCases, type CaseRun, type RunResult } from "./run.ts";
import { missingRunResource, saveTaskStatus } from "./task.ts";
import { startUi } from "./uiServer.ts";
import { generateDrafts, importDocument, initProject } from "./workspace.ts";

export interface CliIO {
  log(message: string): void;
  error(message: string): void;
}

export interface CliDeps {
  cwd: string;
  createSession: (options: BrowserSessionOptions) => Promise<BrowserSession>;
  createId?: () => string;
  signal?: AbortSignal;
  env?: NodeJS.ProcessEnv;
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

  loadProjectEnv(deps.cwd);
  const env = deps.env ?? process.env;

  try {
    if (command.type === "init") {
      const dataDir = resolve(deps.cwd, command.dataDir);
      await initProject(dataDir, {
        name: command.name,
        baseUrl: command.baseUrl,
        loginMethod: command.loginMethod,
        storageStatePath: command.storageStatePath,
      });
      io.log(`已写下项目 ${command.name}`);
      return 0;
    }
    if (command.type === "import") {
      const imported = await importDocument(resolve(deps.cwd, command.dataDir), command.docPath, deps.cwd);
      io.log(`已导入 ${imported.id}，版本 ${imported.version}，${imported.slices} 段`);
      return 0;
    }
    if (command.type === "generate") {
      const configError = modelConfigError(env);
      if (configError) {
        io.error(configError);
        return 1;
      }
      const count = await generateDrafts(resolve(deps.cwd, command.dataDir), deps.cwd, env);
      io.log(`已生成 ${count} 条草稿`);
      return 0;
    }
    if (command.type === "ui") {
      const configError = modelConfigError(env);
      if (configError) {
        io.error(configError);
        return 1;
      }
      await startUi({ cwd: deps.cwd, dataDir: resolve(deps.cwd, command.dataDir), port: command.port, createSession: deps.createSession });
      return 0;
    }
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
  const project = await readProject(paths.dataDir);
  const storageState =
    paths.storageState ?? (project?.storageStatePath ? resolve(deps.cwd, project.storageStatePath) : undefined);
  if (project) {
    const missing = await missingRunResource(paths.dataDir, deps.cwd, project, cases, deps.env ?? process.env);
    if (missing) {
      saveTaskStatus(paths.dataDir, project.id, "waiting_resources");
      throw new Error(missing);
    }
  }
  const caseTarget = resolve(deps.cwd, options.casePath);
  return runCases(
    cases,
    {
      dataDir: paths.dataDir,
      baseURL: options.baseURL ?? project?.baseUrl,
      ignoreHTTPSErrors: options.ignoreHTTPSErrors,
      headless: options.headless,
      storageState,
      timeoutMs: options.timeoutMs,
      files: paths.files,
      signal: deps.signal,
      caseDir: caseTarget.endsWith(".json") ? resolve(caseTarget, "..") : caseTarget,
      visualRoot: deps.cwd,
      judge: missingModelEnv(deps.env ?? process.env).length === 0 ? createPageJudge(deps.env ?? process.env) : undefined,
    },
    deps,
  );
}
