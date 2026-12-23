import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { loadProjectEnv, missingModelEnv, modelConfigError, requireModelConfig } from "./env.ts";

const dirs: string[] = [];

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

test("缺地址或密钥时给出缺了哪一项", () => {
  expect(missingModelEnv({})).toEqual(["E2E_MODEL_URL", "E2E_MODEL_KEY"]);
  expect(missingModelEnv({ E2E_MODEL_URL: "https://example/v1" })).toEqual(["E2E_MODEL_KEY"]);
  expect(modelConfigError({})).toContain("没有配置模型，不能启动。");
  expect(modelConfigError({ E2E_MODEL_URL: "https://example/v1", E2E_MODEL_KEY: "k" })).toBeUndefined();
  expect(requireModelConfig({ E2E_MODEL_URL: " https://example/v1 ", E2E_MODEL_KEY: " k " })).toEqual({
    url: "https://example/v1",
    key: "k",
    name: "gpt-4o-mini",
  });
});

test("从 .env 读出地址和密钥，已有环境变量不被覆盖", async () => {
  const dir = await mkdtemp(join(tmpdir(), "e2e-env-"));
  dirs.push(dir);
  await writeFile(join(dir, ".env"), "E2E_MODEL_URL=http://from-file/v1\nE2E_MODEL_KEY=from-file\n");

  const previousUrl = process.env.E2E_MODEL_URL;
  const previousKey = process.env.E2E_MODEL_KEY;
  delete process.env.E2E_MODEL_URL;
  delete process.env.E2E_MODEL_KEY;
  try {
    loadProjectEnv(dir);
    expect(process.env.E2E_MODEL_URL).toBe("http://from-file/v1");
    expect(process.env.E2E_MODEL_KEY).toBe("from-file");

    process.env.E2E_MODEL_KEY = "already-set";
    loadProjectEnv(dir);
    expect(process.env.E2E_MODEL_KEY).toBe("already-set");
  } finally {
    restoreEnv("E2E_MODEL_URL", previousUrl);
    restoreEnv("E2E_MODEL_KEY", previousKey);
  }
});

function restoreEnv(name: string, value: string | undefined): void {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}
