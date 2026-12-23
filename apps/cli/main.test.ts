import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { BrowserSessionOptions } from "browser";
import { approveCase, createDraftCase } from "e2e";
import { afterEach, expect, test } from "vitest";
import { execute, type CliIO } from "./main.ts";
import { type RunDeps } from "./run.ts";

const dirs: string[] = [];

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

test("帮助走标准输出，错误走标准错误", async () => {
  const io = capture();
  expect(await execute(["help"], io, unusedDeps())).toBe(0);
  expect(io.logs.join("\n")).toContain("e2e-aware run");
  expect(io.logs.join("\n")).toContain("--case");
  expect(io.errors).toEqual([]);

  const bad = capture();
  expect(await execute(["nope"], bad, unusedDeps())).toBe(1);
  expect(bad.errors[0]).toContain("没有这个命令：nope");
});

test("没有模型地址或密钥时，generate 和 ui 都不启动", async () => {
  const generateIo = capture();
  expect(await execute(["generate"], generateIo, unusedDeps())).toBe(1);
  expect(generateIo.errors[0]).toContain("没有配置模型，不能启动。");
  expect(generateIo.errors[0]).toContain("E2E_MODEL_URL");
  expect(generateIo.errors[0]).toContain("E2E_MODEL_KEY");

  const uiIo = capture();
  expect(await execute(["ui"], uiIo, unusedDeps())).toBe(1);
  expect(uiIo.errors[0]).toContain("没有配置模型，不能启动。");

  const half = capture();
  expect(await execute(["ui"], half, { ...unusedDeps(), env: { E2E_MODEL_URL: "https://example/v1" } })).toBe(1);
  expect(half.errors[0]).toContain("缺少：E2E_MODEL_KEY");
});

test("命令把通过和失败的结论打出来", async () => {
  const dir = await mkdtemp(join(tmpdir(), "e2e-cli-"));
  dirs.push(dir);
  await writeFile(join(dir, "order.json"), JSON.stringify(approvedCase()));
  const io = capture();
  const sessions: BrowserSessionOptions[] = [];
  const code = await execute(
    ["run", "--case", "order.json", "--data-dir", "data", "--base-url", "http://127.0.0.1:9", "--ignore-https-errors"],
    io,
    {
    cwd: dir,
    createId: () => "run-1",
    createSession: async (options) => {
      sessions.push(options);
      return {
        tools: {
          navigate: async () => ({ ok: true, durationMs: 1 }),
          screenshot: async () => ({ ok: true, durationMs: 1, data: { path: "shot.png" } }),
          assert: async () => ({ ok: true, passed: false, error: "没有看到订单", durationMs: 1 }),
        } as never,
        networkLog: () => [],
        consoleLog: () => [],
        close: async () => {},
      };
    },
    },
  );

  expect(code).toBe(1);
  expect(io.logs[0]).toContain("创建订单  failed");
  expect(io.logs[0]).toContain("断言不成立  open  没有看到订单");
  expect(io.logs[0]).toContain(join(dir, "data", "reports", "run-1.json"));
  expect(sessions[0]?.baseURL).toBe("http://127.0.0.1:9");
  expect(sessions[0]?.headless).toBe(true);
  expect(sessions[0]?.ignoreHTTPSErrors).toBe(true);
});

function approvedCase() {
  return approveCase(
    createDraftCase({
      id: "case-1",
      projectId: "proj-1",
      name: "创建订单",
      origin: "document",
      sourceDocumentIds: ["doc-1"],
      steps: [
        {
          id: "open",
          description: "打开订单",
          action: { type: "navigate", url: "/orders" },
          expectedResult: "看到订单",
          assertions: [{ type: "url", expected: "/orders" }],
        },
      ],
    }),
  );
}

function capture(): CliIO & { logs: string[]; errors: string[] } {
  const logs: string[] = [];
  const errors: string[] = [];
  return {
    logs,
    errors,
    log: (message) => logs.push(message),
    error: (message) => errors.push(message),
  };
}

function unusedDeps(): RunDeps & { cwd: string; env: NodeJS.ProcessEnv } {
  return {
    cwd: "/tmp",
    env: {},
    createSession: async () => {
      throw new Error("不应该打开浏览器");
    },
  };
}
