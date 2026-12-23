import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { approveCase, createDraftCase } from "e2e";
import { afterEach, expect, test } from "vitest";
import { injectSecrets } from "./secrets.ts";

const dirs: string[] = [];

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

test("占位符换成密钥，用例对象里的原文不被改掉", async () => {
  const dir = await mkdtemp(join(tmpdir(), "e2e-secret-"));
  dirs.push(dir);
  await writeFile(join(dir, "secrets.json"), JSON.stringify({ E2E_PASSWORD: "from-file" }));
  const testCase = approveCase(
    createDraftCase({
      id: "login",
      projectId: "local",
      name: "登录",
      origin: "document",
      sourceDocumentIds: ["manual"],
      steps: [
        {
          id: "password",
          description: "填写密码",
          action: { type: "fill", target: { label: "密码" }, value: "$secret:E2E_PASSWORD" },
          expectedResult: "密码已填入",
          assertions: [{ type: "value", target: { label: "密码" }, expected: "$secret:E2E_PASSWORD" }],
        },
      ],
    }),
  );
  const injected = await injectSecrets(testCase, dir, {});
  expect(injected.steps[0]?.action).toMatchObject({ value: "from-file" });
  expect(injected.steps[0]?.assertions[0]).toMatchObject({ expected: "from-file" });
  expect(testCase.steps[0]?.action).toMatchObject({ value: "$secret:E2E_PASSWORD" });
  expect(testCase.steps[0]?.assertions[0]).toMatchObject({ expected: "$secret:E2E_PASSWORD" });
  const envWins = await injectSecrets(testCase, dir, { E2E_PASSWORD: "from-env" });
  expect(envWins.steps[0]?.action).toMatchObject({ value: "from-env" });
  await expect(injectSecrets(testCase, dir, {})).resolves.toBeTruthy();
  await writeFile(join(dir, "secrets.json"), "{}");
  await expect(injectSecrets(testCase, dir, {})).rejects.toThrow("缺少密钥：E2E_PASSWORD");
  expect(await readFile(join(dir, "secrets.json"), "utf8")).not.toContain("from-file");
});
