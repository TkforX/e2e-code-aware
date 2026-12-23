import { stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { TestCase } from "e2e";
import { listCaseFiles } from "e2e";
import { openLibrary } from "store";
import { readProject, type ProjectConfig } from "./project.ts";
import { missingSecret } from "./secrets.ts";

export const TASK_ID = "generate";

export type TaskStatus =
  | "generating"
  | "waiting_review"
  | "waiting_resources"
  | "ready"
  | "running"
  | "completed"
  | "failed";

export function saveTaskStatus(dataDir: string, projectId: string, status: TaskStatus): void {
  const library = openLibrary(join(dataDir, "e2e.sqlite"));
  try {
    library.saveTask({ id: TASK_ID, projectId, status, updatedAt: new Date().toISOString() });
  } finally {
    library.close();
  }
}

export function readTaskStatus(dataDir: string): string | undefined {
  const library = openLibrary(join(dataDir, "e2e.sqlite"));
  try {
    return library.getTask(TASK_ID)?.status;
  } finally {
    library.close();
  }
}

/** 按当前用例和资源重算审核后的状态。执行中的 running 不在这里改。 */
export async function refreshTaskStatus(
  dataDir: string,
  cwd: string,
  env: NodeJS.ProcessEnv,
): Promise<TaskStatus | undefined> {
  const project = await readProject(dataDir);
  if (!project) return undefined;
  const cases = await listCaseFiles(resolve(cwd, "cases"));
  const status = await nextTaskStatus(dataDir, cwd, project, cases, env);
  saveTaskStatus(dataDir, project.id, status);
  return status;
}

export async function nextTaskStatus(
  dataDir: string,
  cwd: string,
  project: ProjectConfig,
  cases: readonly TestCase[],
  env: NodeJS.ProcessEnv,
): Promise<TaskStatus> {
  if (cases.some((testCase) => testCase.status === "draft")) return "waiting_review";
  if (await missingRunResource(dataDir, cwd, project, cases, env)) return "waiting_resources";
  return "ready";
}

export async function missingRunResource(
  dataDir: string,
  cwd: string,
  project: ProjectConfig,
  cases: readonly TestCase[],
  env: NodeJS.ProcessEnv,
): Promise<string | undefined> {
  if (project.loginMethod === "storageState") {
    const filePath = project.storageStatePath ? resolve(cwd, project.storageStatePath) : "";
    if (!filePath || !(await isFile(filePath))) return "缺少登录状态文件";
  }
  for (const testCase of cases.filter((item) => item.status === "approved")) {
    const missing = await missingSecret(testCase, dataDir, env);
    if (missing) return missing;
  }
  return undefined;
}

async function isFile(filePath: string): Promise<boolean> {
  try {
    return (await stat(filePath)).isFile();
  } catch {
    return false;
  }
}
