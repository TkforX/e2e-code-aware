import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { isEnoent } from "./fsError.ts";

export const projectSchema = z
  .strictObject({
    id: z.string().min(1),
    name: z.string().min(1, "项目名称不能为空"),
    baseUrl: z.string().min(1, "被测地址不能为空"),
    loginMethod: z.enum(["password", "storageState"]),
    storageStatePath: z.string().min(1).optional(),
  })
  .superRefine((value, context) => {
    if (value.loginMethod === "storageState" && !value.storageStatePath) {
      context.addIssue("storageState 登录要提供登录状态文件");
    }
  });

export type ProjectConfig = z.infer<typeof projectSchema>;

export function projectPath(dataDir: string): string {
  return join(dataDir, "project.json");
}

export async function readProject(dataDir: string): Promise<ProjectConfig | undefined> {
  try {
    const text = await readFile(projectPath(dataDir), "utf8");
    const parsed = projectSchema.safeParse(JSON.parse(text));
    if (!parsed.success) throw new Error(parsed.error.issues.map((issue) => issue.message).join("；"));
    return parsed.data;
  } catch (error) {
    if (isEnoent(error)) return undefined;
    throw error;
  }
}

export async function writeProject(dataDir: string, project: ProjectConfig): Promise<void> {
  const parsed = projectSchema.safeParse(project);
  if (!parsed.success) throw new Error(parsed.error.issues.map((issue) => issue.message).join("；"));
  await mkdir(dataDir, { recursive: true });
  await writeFile(projectPath(dataDir), `${JSON.stringify(parsed.data, null, 2)}\n`);
}
