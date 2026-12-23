import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, unlink } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { sliceMarkdown } from "document";
import { createCaseGenerator } from "e2e";
import { openLibrary } from "store";
import { writeCaseFile } from "e2e";
import { createHttpCaseModel } from "./model.ts";
import { readProject, writeProject, type ProjectConfig } from "./project.ts";

export async function initProject(
  dataDir: string,
  input: { name: string; baseUrl: string; loginMethod: ProjectConfig["loginMethod"]; storageStatePath?: string },
): Promise<ProjectConfig> {
  const project: ProjectConfig = {
    id: "local",
    name: input.name,
    baseUrl: input.baseUrl,
    loginMethod: input.loginMethod,
    ...(input.storageStatePath ? { storageStatePath: input.storageStatePath } : {}),
  };
  await writeProject(dataDir, project);
  const library = openLibrary(join(dataDir, "e2e.sqlite"));
  try {
    library.saveProject({ ...project, updatedAt: new Date().toISOString() });
  } finally {
    library.close();
  }
  return project;
}

export async function importDocument(dataDir: string, docPath: string, cwd: string): Promise<{ id: string; version: number; slices: number }> {
  const project = await readProject(dataDir);
  if (!project) throw new Error("先执行 e2e-aware init");
  const source = resolve(cwd, docPath);
  const markdown = await readFile(source, "utf8");
  const id = basename(source).replace(/\.md$/i, "") || "manual";
  const storagePath = join(dataDir, "documents", `${id}.md`);
  await mkdir(join(dataDir, "documents"), { recursive: true });
  await copyFile(source, storagePath);
  const slices = sliceMarkdown(id, markdown);
  const library = openLibrary(join(dataDir, "e2e.sqlite"));
  try {
    const saved = library.saveDocument(
      {
        id,
        projectId: project.id,
        name: basename(source),
        storagePath,
        version: 1,
        contentHash: createHash("sha256").update(markdown).digest("hex"),
        createdAt: new Date().toISOString(),
      },
      slices.map((slice, position) => ({
        documentId: slice.documentId,
        position,
        heading: slice.heading,
        text: slice.text,
        start: slice.start,
        end: slice.end,
      })),
    );
    return { id: saved.id, version: saved.version, slices: slices.length };
  } finally {
    library.close();
  }
}

export async function generateDrafts(dataDir: string, cwd: string, env: NodeJS.ProcessEnv): Promise<number> {
  const project = await readProject(dataDir);
  if (!project) throw new Error("先执行 e2e-aware init");
  const model = createHttpCaseModel(env);
  const library = openLibrary(join(dataDir, "e2e.sqlite"));
  const taskId = "generate";
  library.saveTask({ id: taskId, projectId: project.id, status: "generating", updatedAt: new Date().toISOString() });
  try {
    const sources = library.listDocuments(project.id).flatMap((document) =>
      library.listSlices(document.id, document.version).map((slice) => ({
        documentId: slice.documentId,
        excerpt: slice.text,
        heading: slice.heading,
        start: slice.start,
        end: slice.end,
      })),
    );
    if (sources.length === 0) throw new Error("还没有导入文档");
    const cases = await createCaseGenerator(model).generate({ projectId: project.id, sources });
    const caseDir = resolve(cwd, "cases");
    const written: string[] = [];
    try {
      for (const testCase of cases) written.push(await writeCaseFile(caseDir, testCase));
    } catch (error) {
      // 写到一半失败时撤掉已经落盘的草稿，避免留下半成品。
      await Promise.all(written.map((filePath) => unlink(filePath).catch(() => undefined)));
      throw error;
    }
    library.saveTask({ id: taskId, projectId: project.id, status: "waiting_review", updatedAt: new Date().toISOString() });
    return cases.length;
  } catch (error) {
    library.saveTask({ id: taskId, projectId: project.id, status: "failed", updatedAt: new Date().toISOString() });
    throw error;
  } finally {
    library.close();
  }
}
