import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { BrowserSession, BrowserSessionOptions, ToolResult } from "browser";
import { approveCase, createDraftCase, type TestCase } from "e2e";
import { openLibrary, openStore } from "store";
import { afterEach, expect, test } from "vitest";
import { execute } from "./main.ts";
import { loadCases, runCases, type RunDeps } from "./run.ts";

const dirs: string[] = [];

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

test("文件和目录都能读出用例", async () => {
  const dir = await makeTemp();
  const approved = sampleCase("case-1", "创建订单");
  await writeFile(join(dir, "b.json"), JSON.stringify(sampleCase("case-2", "查看订单")));
  await writeFile(join(dir, "a.json"), JSON.stringify(approved));
  await writeFile(join(dir, "note.txt"), "忽略");

  const fromFile = await loadCases(join(dir, "a.json"));
  const fromDir = await loadCases(dir);

  expect(fromFile.map((item) => item.id)).toEqual(["case-1"]);
  expect(fromDir.map((item) => item.name)).toEqual(["创建订单", "查看订单"]);
  await expect(loadCases(join(dir, "missing.json"))).rejects.toThrow("找不到用例");
  await expect(loadCases(join(dir, "note.txt"))).rejects.toThrow("不是合法的 JSON");
});

test("通过的用例写出报告，失败的用例继续往下跑", async () => {
  const dir = await makeTemp();
  const sessions: BrowserSessionOptions[] = [];
  const closed: string[] = [];
  const deps = fakeDeps(sessions, closed, {
    click: async () => ({ ok: false, error: "元素找不到", durationMs: 4 }),
  });
  const result = await runCases(
    [sampleCase("case-1", "创建订单", true), sampleCase("case-2", "查看订单")],
    { dataDir: dir, headless: true, ignoreHTTPSErrors: false, files: new Map() },
    deps,
  );

  expect(result.exitCode).toBe(1);
  expect(result.runs.map((item) => item.report.status)).toEqual(["failed", "passed"]);
  expect(result.runs[0]?.explanation).toMatchObject({ layer: "action", stepId: "open", message: "元素找不到" });
  expect(closed).toEqual(["run-1", "run-2"]);
  expect(sessions[0]?.artifactDir).toBe(join(dir, "artifacts", "run-1"));
  expect(sessions[0]?.headless).toBe(true);
  const saved = JSON.parse(await readFile(result.runs[0]?.reportPath ?? "", "utf8")) as { status: string };
  expect(saved.status).toBe("failed");

  const store = openStore(join(dir, "e2e.sqlite"));
  const failed = store.get("run-1");
  const passed = store.get("run-2");
  store.close();
  expect(failed?.steps[0]).toMatchObject({ stepId: "open", status: "failed", actionOk: false, error: "元素找不到" });
  expect(failed?.steps[0]?.assertionPassed).toBeUndefined();
  expect(passed?.status).toBe("passed");
  expect(passed?.steps[0]?.assertionPassed).toBe(true);
});

test("断言失败写进库，和工具失败分开", async () => {
  const dir = await makeTemp();
  const deps = fakeDeps([], [], {
    assert: async () => ({ ok: true, passed: false, error: "没有看到订单", durationMs: 3 }),
  });
  const result = await runCases(
    [sampleCase("case-1", "创建订单")],
    { dataDir: dir, headless: true, ignoreHTTPSErrors: false, files: new Map() },
    deps,
  );

  expect(result.exitCode).toBe(1);
  expect(result.runs[0]?.explanation).toMatchObject({ layer: "assertion", stepId: "open" });
  const store = openStore(join(dir, "e2e.sqlite"));
  const saved = store.get("run-1");
  store.close();
  expect(saved?.steps[0]).toMatchObject({
    stepId: "open",
    status: "failed",
    actionOk: true,
    assertionPassed: false,
    error: "没有看到订单",
  });
});

test("填写的密码不进库", async () => {
  const dir = await makeTemp();
  const deps = fakeDeps([], [], {});
  await runCases(
    [passwordCase()],
    { dataDir: dir, headless: true, ignoreHTTPSErrors: false, files: new Map() },
    deps,
  );
  const bytes = await readFile(join(dir, "e2e.sqlite"));
  expect(bytes.includes("mock-password")).toBe(false);
});

test("密钥注入后，报告和库里都没有密码原文", async () => {
  const dir = await makeTemp();
  const previous = process.env.E2E_PASSWORD;
  process.env.E2E_PASSWORD = "mock-password";
  const filled: string[] = [];
  const deps = fakeDeps([], [], {
    fill: async (_target, value) => {
      filled.push(value);
      return { ok: true, durationMs: 1 };
    },
  });
  try {
    const result = await runCases(
      [secretCase()],
      { dataDir: dir, headless: true, ignoreHTTPSErrors: false, files: new Map() },
      deps,
    );
    expect(result.exitCode).toBe(0);
    expect(filled).toEqual(["mock-password"]);
    const report = await readFile(result.runs[0]?.reportPath ?? "", "utf8");
    const database = await readFile(join(dir, "e2e.sqlite"));
    expect(report.includes("mock-password")).toBe(false);
    expect(database.includes("mock-password")).toBe(false);
  } finally {
    if (previous === undefined) delete process.env.E2E_PASSWORD;
    else process.env.E2E_PASSWORD = previous;
  }
});

test("写库失败时退出码为 1", async () => {
  const dir = await makeTemp();
  await writeFile(join(dir, "order.json"), JSON.stringify(sampleCase("case-1", "创建订单")));
  await mkdir(join(dir, "data", "e2e.sqlite"), { recursive: true });
  const errors: string[] = [];
  const code = await execute(
    ["run", "--case", "order.json", "--data-dir", "data"],
    { log() {}, error: (message) => errors.push(message) },
    {
      cwd: dir,
      createSession: async () => {
        throw new Error("不应该打开");
      },
    },
  );
  expect(code).toBe(1);
  expect(errors.join("\n").length).toBeGreaterThan(0);
});

test("跑通后把定位写回用例步骤，下次按写回的定位执行", async () => {
  const dir = await makeTemp();
  const casePath = join(dir, "click.json");
  const approved = approveCase(
    createDraftCase({
      id: "case-click",
      projectId: "proj-1",
      name: "提交",
      origin: "document",
      sourceDocumentIds: ["doc-1"],
      steps: [
        {
          id: "submit",
          description: "提交",
          action: { type: "click", target: { text: "提交" } },
          expectedResult: "提交成功",
          assertions: [{ type: "text", expected: "完成" }],
        },
      ],
    }),
  );
  await writeFile(casePath, `${JSON.stringify(approved, null, 2)}\n`);
  const before = await readFile(casePath, "utf8");
  const seen: unknown[] = [];
  const first = fakeDeps([], [], {
    click: async (target) => {
      seen.push(target);
      return { ok: true, durationMs: 1, resolved: { role: "button", name: "提交" } };
    },
  });
  await runCases(
    [approved],
    { dataDir: dir, headless: true, ignoreHTTPSErrors: false, files: new Map(), caseDir: dir },
    first,
  );
  const written = JSON.parse(await readFile(casePath, "utf8")) as { steps: Array<{ action: { target: unknown } }> };
  expect(written.steps[0]?.action.target).toEqual({ role: "button", name: "提交" });
  expect(await readFile(casePath, "utf8")).not.toBe(before);

  const second = fakeDeps([], [], {
    click: async (target) => {
      seen.push(target);
      return { ok: true, durationMs: 1, resolved: { role: "button", name: "提交" } };
    },
  });
  const reloaded = JSON.parse(await readFile(casePath, "utf8")) as typeof approved;
  await runCases(
    [reloaded],
    { dataDir: dir, headless: true, ignoreHTTPSErrors: false, files: new Map(), caseDir: dir },
    second,
  );
  expect(seen).toEqual([{ text: "提交" }, { role: "button", name: "提交" }]);
  const library = openLibrary(join(dir, "e2e.sqlite"));
  expect(library.getTask("generate")?.status).toBe("completed");
  library.close();
});

test("没通过审核的用例不会打开浏览器", async () => {
  let opened = false;
  const deps: RunDeps = {
    createSession: async () => {
      opened = true;
      throw new Error("不应该打开");
    },
  };
  await expect(
    runCases(
      [createDraftCase(sampleInput("case-1", "草稿"))],
      { dataDir: "/tmp/unused", headless: true, ignoreHTTPSErrors: false, files: new Map() },
      deps,
    ),
  ).rejects.toThrow("只能执行审核通过的用例：草稿");
  expect(opened).toBe(false);
});

test("会话起不来时记下错误并继续", async () => {
  const dir = await makeTemp();
  let calls = 0;
  const deps: RunDeps = {
    createId: () => `run-${(calls += 1)}`,
    createSession: async (options) => {
      if (options.artifactDir.endsWith("run-1")) throw new Error("浏览器起不来");
      return openSession(options.artifactDir);
    },
  };
  const result = await runCases(
    [sampleCase("case-1", "创建订单"), sampleCase("case-2", "查看订单")],
    { dataDir: dir, headless: true, ignoreHTTPSErrors: false, files: new Map() },
    deps,
  );
  expect(result.exitCode).toBe(1);
  expect(result.errors).toEqual(["创建订单：浏览器起不来"]);
  expect(result.runs.map((item) => item.name)).toEqual(["查看订单"]);

  const store = openStore(join(dir, "e2e.sqlite"));
  const failed = store.get("run-1");
  store.close();
  expect(failed).toMatchObject({ status: "failed", goalReached: false, error: "浏览器起不来", steps: [] });
});

test("上传文件不存在时不打开浏览器", async () => {
  const dir = await makeTemp();
  let opened = false;
  const deps: RunDeps = {
    createSession: async () => {
      opened = true;
      throw new Error("不应该打开");
    },
  };
  await expect(
    runCases(
      [sampleCase("case-1", "创建订单")],
      { dataDir: dir, headless: true, ignoreHTTPSErrors: false, files: new Map([["invoice", join(dir, "missing.pdf")]]) },
      deps,
    ),
  ).rejects.toThrow("找不到上传文件：invoice");
  expect(opened).toBe(false);
});

function fakeDeps(
  sessions: BrowserSessionOptions[],
  closed: string[],
  overrides: Partial<BrowserSession["tools"]> = {},
): RunDeps {
  let index = 0;
  return {
    createId: () => {
      index += 1;
      return `run-${index}`;
    },
    createSession: async (options) => {
      sessions.push(options);
      const session = openSession(options.artifactDir, overrides);
      const close = session.close.bind(session);
      session.close = async () => {
        closed.push(options.artifactDir.endsWith("run-1") ? "run-1" : "run-2");
        await close();
      };
      return session;
    },
  };
}

function openSession(artifactDir: string, overrides: Partial<BrowserSession["tools"]> = {}): BrowserSession {
  const ok = (): ToolResult => ({ ok: true, durationMs: 1 });
  const tools = {
    navigate: async () => ok(),
    click: async () => ok(),
    fill: async () => ok(),
    select: async () => ok(),
    upload: async () => ok(),
    wait: async () => ok(),
    snapshot: async () => ok(),
    screenshot: async () => ({ ok: true, durationMs: 1, data: { path: join(artifactDir, "shot.png") } }),
    assert: async () => ({ ok: true, passed: true, durationMs: 1 }),
    ...overrides,
  };
  return {
    tools: tools as BrowserSession["tools"],
    networkLog: () => [{ url: "https://example.test/orders", method: "GET", resourceType: "document", status: 200 }],
    consoleLog: () => [],
    close: async () => {},
  };
}

function sampleCase(id: string, name: string, failClick = false): TestCase {
  return approveCase(createDraftCase(sampleInput(id, name, failClick)));
}

function secretCase(): TestCase {
  return approveCase(
    createDraftCase({
      id: "login-secret",
      projectId: "proj-1",
      name: "登录",
      origin: "document",
      sourceDocumentIds: ["doc-1"],
      steps: [
        {
          id: "password",
          description: "填写密码",
          action: { type: "fill", target: { label: "密码" }, value: "$secret:E2E_PASSWORD" },
          expectedResult: "密码已填入",
          assertions: [{ type: "url", expected: "/home" }],
        },
      ],
    }),
  );
}

function passwordCase(): TestCase {
  return approveCase(
    createDraftCase({
      id: "login",
      projectId: "proj-1",
      name: "登录",
      origin: "document",
      sourceDocumentIds: ["doc-1"],
      steps: [
        {
          id: "password",
          description: "填写密码",
          action: { type: "fill", target: { label: "密码" }, value: "mock-password" },
          expectedResult: "密码已填入",
          assertions: [{ type: "url", expected: "/home" }],
        },
      ],
    }),
  );
}

function sampleInput(id: string, name: string, failClick = false) {
  return {
    id,
    projectId: "proj-1",
    name,
    origin: "document" as const,
    sourceDocumentIds: ["doc-1"],
    steps: [
      {
        id: "open",
        description: "打开订单",
        action: failClick
          ? ({ type: "click", target: { role: "button", name: "提交" } } as const)
          : ({ type: "navigate", url: "/orders" } as const),
        expectedResult: "看到订单",
        assertions: [{ type: "url" as const, expected: "/orders" }],
      },
    ],
  };
}

async function makeTemp(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "e2e-cli-"));
  dirs.push(dir);
  await mkdir(dir, { recursive: true });
  return dir;
}
