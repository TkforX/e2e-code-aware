import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { LocatorTarget } from "browser";
import { parseTestCase, type TestCase, type TestReport } from "e2e";
import { openLibrary } from "store";
import { isEnoent } from "./fsError.ts";

/** 只改这次执行用的副本。已通过的用例文件保持原样。 */
export function applyResolvedLocators(dataDir: string, testCase: TestCase): TestCase {
  const library = openLibrary(join(dataDir, "e2e.sqlite"));
  try {
    const reused = new Map(
      library
        .listSuggestions(testCase.id)
        .filter((item) => item.caseVersion === testCase.version && item.status === "accepted")
        .map((item) => [item.stepId, item.target as LocatorTarget]),
    );
    if (reused.size === 0) return testCase;
    return {
      ...testCase,
      steps: testCase.steps.map((step) => {
        const target = reused.get(step.id);
        if (!target || !("target" in step.action)) return step;
        return { ...step, action: { ...step.action, target } };
      }),
    };
  } finally {
    library.close();
  }
}

/**
 * 跑通后把定位写回用例步骤。版本和审核状态不变。
 * 已通过的用例执行期间不改文件，写回发生在这次执行结束之后。
 */
export async function writeResolvedLocators(caseDir: string, testCase: TestCase, report: TestReport): Promise<void> {
  const filePath = await findCaseFile(caseDir, testCase.id);
  if (!filePath) return;
  const parsed = parseTestCase(JSON.parse(await readFile(filePath, "utf8")));
  if (!parsed.ok) return;
  const current = parsed.data;
  if (current.version !== testCase.version) return;
  let changed = false;
  const steps = current.steps.map((step) => {
    const resolved = report.steps.find((item) => item.stepId === step.id && item.status === "passed")?.resolved;
    if (!resolved || !("target" in step.action)) return step;
    if (JSON.stringify(step.action.target) === JSON.stringify(resolved)) return step;
    changed = true;
    return { ...step, action: { ...step.action, target: resolved } };
  });
  if (!changed) return;
  const next = { ...current, steps, updatedAt: new Date().toISOString() };
  await writeFile(filePath, `${JSON.stringify(next, null, 2)}\n`);
}

async function findCaseFile(caseDir: string, id: string): Promise<string | undefined> {
  const named = join(caseDir, `${id}.json`);
  try {
    const parsed = parseTestCase(JSON.parse(await readFile(named, "utf8")));
    if (parsed.ok && parsed.data.id === id) return named;
  } catch (error) {
    if (!isEnoent(error)) throw error;
  }
  let names: string[] = [];
  try {
    names = (await readdir(caseDir)).filter((name) => name.endsWith(".json"));
  } catch (error) {
    if (isEnoent(error)) return undefined;
    throw error;
  }
  for (const name of names) {
    const filePath = join(caseDir, name);
    try {
      const parsed = parseTestCase(JSON.parse(await readFile(filePath, "utf8")));
      if (parsed.ok && parsed.data.id === id) return filePath;
    } catch {
      // 目录里可能有不是用例的 json，跳过。
    }
  }
  return undefined;
}

/** 跑通后的定位直接可复用。文件写回失败时，下次仍可读库。 */
export function saveResolvedLocators(dataDir: string, testCase: TestCase, report: TestReport): void {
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
        status: "accepted",
      });
    }
  } finally {
    library.close();
  }
}
