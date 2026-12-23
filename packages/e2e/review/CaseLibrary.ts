import { mkdir, readdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  approveCase,
  createDraftCase,
  deprecateCase,
  openRevision,
  parseTestCase,
  updateDraft,
  type DraftCaseInput,
  type TestCase,
  type TestCaseRevision,
} from "../testcase/TestCase.ts";

export async function listCaseFiles(directory: string): Promise<TestCase[]> {
  let names: string[] = [];
  try {
    names = (await readdir(directory)).filter((name) => name.endsWith(".json")).sort();
  } catch (error) {
    if (isEnoent(error)) return [];
    throw error;
  }
  const cases: TestCase[] = [];
  for (const name of names) cases.push(await readCaseFile(join(directory, name)));
  return cases;
}

export async function readCaseFile(filePath: string): Promise<TestCase> {
  const parsed = parseTestCase(JSON.parse(await readFile(filePath, "utf8")));
  if (!parsed.ok) throw new Error(`${filePath}：${parsed.error}`);
  return parsed.data;
}

export async function writeCaseFile(directory: string, testCase: TestCase): Promise<string> {
  await mkdir(directory, { recursive: true });
  const filePath = join(directory, `${testCase.id}.json`);
  await writeFile(filePath, `${JSON.stringify(testCase, null, 2)}\n`);
  return filePath;
}

export async function approveCaseFile(directory: string, id: string): Promise<TestCase> {
  const current = await readCaseFile(join(directory, `${id}.json`));
  const approved = approveCase(current);
  await writeCaseFile(directory, approved);
  return approved;
}

export async function updateCaseFile(directory: string, id: string, patch: TestCaseRevision): Promise<TestCase> {
  const current = await readCaseFile(join(directory, `${id}.json`));
  const next = current.status === "approved" ? openRevision(current, patch) : updateDraft(current, patch);
  await writeCaseFile(directory, next);
  return next;
}

export async function deleteCaseFile(directory: string, id: string): Promise<TestCase | undefined> {
  const filePath = join(directory, `${id}.json`);
  const current = await readCaseFile(filePath);
  if (current.status === "draft") {
    await unlink(filePath);
    return undefined;
  }
  const deprecated = deprecateCase(current);
  await writeCaseFile(directory, deprecated);
  return deprecated;
}

export async function addCaseFile(directory: string, input: DraftCaseInput): Promise<TestCase> {
  const draft = createDraftCase(input);
  await writeCaseFile(directory, draft);
  return draft;
}

function isEnoent(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}
