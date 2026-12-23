import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { TestCase } from "e2e";
import { isEnoent } from "./fsError.ts";

const SECRET = /^\$secret:([A-Za-z0-9_]+)$/;

/** 只改这次执行用的副本。用例文件里仍是占位符。 */
export async function injectSecrets(
  testCase: TestCase,
  dataDir: string,
  env: NodeJS.ProcessEnv,
): Promise<TestCase> {
  const fileSecrets = await readSecretFile(dataDir);
  const steps = testCase.steps.map((step) => {
    const assertions = step.assertions.map((assertion) => {
      if (!("expected" in assertion) || typeof assertion.expected !== "string") return assertion;
      return { ...assertion, expected: resolveSecret(assertion.expected, env, fileSecrets) };
    });
    if (step.action.type !== "fill") return { ...step, assertions };
    return {
      ...step,
      assertions,
      action: { ...step.action, value: resolveSecret(step.action.value, env, fileSecrets) },
    };
  });
  return { ...testCase, steps };
}

function resolveSecret(value: string, env: NodeJS.ProcessEnv, fileSecrets: Record<string, string>): string {
  const key = secretKey(value);
  if (!key) return value;
  const resolved = env[key] ?? fileSecrets[key];
  if (!resolved) throw new Error(`缺少密钥：${key}`);
  return resolved;
}

export async function missingSecret(
  testCase: TestCase,
  dataDir: string,
  env: NodeJS.ProcessEnv,
): Promise<string | undefined> {
  const fileSecrets = await readSecretFile(dataDir);
  for (const step of testCase.steps) {
    for (const value of secretValues(step)) {
      const key = secretKey(value);
      if (!key) continue;
      if (!(env[key] ?? fileSecrets[key])) return `缺少密钥：${key}`;
    }
  }
  return undefined;
}

function secretValues(step: TestCase["steps"][number]): string[] {
  const values: string[] = [];
  if (step.action.type === "fill") values.push(step.action.value);
  for (const assertion of step.assertions) {
    if ("expected" in assertion && typeof assertion.expected === "string") values.push(assertion.expected);
  }
  return values;
}

function secretKey(value: string): string | undefined {
  return SECRET.exec(value)?.[1];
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
