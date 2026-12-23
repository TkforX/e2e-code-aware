import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { TestCase } from "e2e";

const SECRET = /^\$secret:([A-Za-z0-9_]+)$/;

/** 只改这次执行用的副本。用例文件里仍是占位符。 */
export async function injectSecrets(
  testCase: TestCase,
  dataDir: string,
  env: NodeJS.ProcessEnv,
): Promise<TestCase> {
  const fileSecrets = await readSecretFile(dataDir);
  const steps = testCase.steps.map((step) => {
    if (step.action.type !== "fill") return step;
    const match = SECRET.exec(step.action.value);
    if (!match?.[1]) return step;
    const value = env[match[1]] ?? fileSecrets[match[1]];
    if (!value) throw new Error(`缺少密钥：${match[1]}`);
    return { ...step, action: { ...step.action, value } };
  });
  return { ...testCase, steps };
}

async function readSecretFile(dataDir: string): Promise<Record<string, string>> {
  try {
    const parsed = JSON.parse(await readFile(join(dataDir, "secrets.json"), "utf8")) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("secrets.json 必须是对象");
    const secrets: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "string") secrets[key] = value;
    }
    return secrets;
  } catch (error) {
    if (isEnoent(error)) return {};
    throw error;
  }
}

function isEnoent(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}
