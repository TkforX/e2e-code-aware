import type { Assertion, BrowserTools, ToolResult } from "browser";
import { expect, test } from "vitest";
import { approveCase, createDraftCase, deprecateCase, type TestCase } from "../testcase/TestCase.ts";
import type { TestStep } from "../testcase/TestStep.ts";
import { E2EExecutor, type ExecutorTools } from "./E2EExecutor.ts";

test("会话工具可以直接交给执行器", () => {
  const fit: BrowserTools extends ExecutorTools ? true : false = true;
  expect(fit).toBe(true);
});

const urlAssertion: Assertion = { type: "url", expected: "/orders" };

/** data 用 never，好让没有载荷的成功结果能赋给任意 ToolResult。 */
function done(extra: Omit<Partial<ToolResult<never>>, "data"> = {}): ToolResult<never> {
  return { ok: true, durationMs: 1, ...extra };
}

function doneWith<T>(data: T): ToolResult<T> {
  return { ok: true, durationMs: 1, data };
}

function step(id: string, action: TestStep["action"], assertions: Assertion[] = []): TestStep {
  return {
    id,
    description: id,
    action,
    expectedResult: "页面有结果",
    assertions,
  };
}

function approved(steps: TestStep[], assertions: Assertion[] = []): TestCase {
  return approveCase(
    createDraftCase({
      id: "case-1",
      projectId: "proj-1",
      name: "创建订单",
      origin: "document",
      sourceDocumentIds: ["doc-1"],
      steps,
      assertions,
    }),
  );
}

function createTools(on?: Partial<ExecutorTools>) {
  const calls: string[] = [];
  const tools: ExecutorTools = {
    navigate: async (url) => {
      calls.push(`navigate ${url}`);
      return on?.navigate ? on.navigate(url) : done();
    },
    click: async (target) => {
      calls.push("click");
      return on?.click ? on.click(target) : done();
    },
    fill: async (target, value) => {
      calls.push(`fill ${value}`);
      return on?.fill ? on.fill(target, value) : done();
    },
    select: async (target, value) => {
      calls.push("select");
      return on?.select ? on.select(target, value) : done();
    },
    upload: async (target, filePath) => {
      calls.push(`upload ${filePath}`);
      return on?.upload ? on.upload(target, filePath) : done();
    },
    wait: async (condition) => {
      calls.push("wait");
      return on?.wait ? on.wait(condition) : done();
    },
    snapshot: async () => {
      calls.push("snapshot");
      return on?.snapshot
        ? on.snapshot()
        : doneWith({ url: "https://example.test/orders", title: "订单", aria: "", path: "snap.txt" });
    },
    screenshot: async () => {
      calls.push("screenshot");
      return on?.screenshot ? on.screenshot() : doneWith({ path: "shot.png" });
    },
    assert: async (assertion) => {
      calls.push(`assert ${assertion.type}`);
      return on?.assert ? on.assert(assertion) : done({ passed: true });
    },
  };
  return { calls, tools };
}

test("动作按类型交给对应工具，每步留截图", async () => {
  const { calls, tools } = createTools();
  const executor = new E2EExecutor({
    tools,
    createId: () => "run-1",
    gitCommitSha: "abc",
    resolveFile: (fileId) => (fileId === "invoice" ? "/tmp/invoice.pdf" : undefined),
  });
  const report = await executor.run(
    approved(
      [
        step("open", { type: "navigate", url: "/orders" }),
        step("submit", { type: "click", target: { role: "button", name: "提交" } }),
        step("amount", { type: "fill", target: { label: "金额" }, value: "10" }),
        step("status", { type: "select", target: { label: "状态" }, value: "paid" }),
        step("file", { type: "upload", target: { css: "input[type=file]" }, fileId: "invoice" }),
        step("wait", { type: "wait", condition: { type: "url", expected: "/orders" } }),
        step("tree", { type: "snapshot" }),
      ],
      [urlAssertion],
    ),
  );

  expect(calls.filter((call) => call !== "screenshot")).toEqual([
    "navigate /orders",
    "click",
    "fill 10",
    "select",
    "upload /tmp/invoice.pdf",
    "wait",
    "snapshot",
    "assert url",
  ]);
  expect(calls.filter((call) => call === "screenshot")).toHaveLength(8);
  expect(report).toMatchObject({
    id: "run-1",
    testCaseId: "case-1",
    testCaseVersion: 1,
    gitCommitSha: "abc",
    status: "passed",
    goalReached: true,
    summary: { passed: 7, failed: 0, skipped: 0 },
  });
  expect(report.steps[6]?.domSnapshotPath).toBe("snap.txt");
  expect(report.steps[1]?.assertionPassed).toBeUndefined();
  expect(report.caseScreenshotPath).toBe("shot.png");
});

test("断言失败就停，并且和工具失败分开", async () => {
  const { calls, tools } = createTools({
    assert: async () => done({ passed: false, error: "没有看到订单" }),
  });
  const testCase = approved([
    step("submit", { type: "click", target: { role: "button", name: "提交" } }, [urlAssertion, { type: "title", expected: "订单" }]),
    step("again", { type: "fill", target: { label: "备注" }, value: "加急" }),
  ]);
  const before = structuredClone(testCase);
  const report = await executorOf(tools).run(testCase);

  expect(testCase).toEqual(before);
  expect(calls.filter((call) => call !== "screenshot")).toEqual(["click", "assert url"]);
  expect(report.status).toBe("failed");
  expect(report.goalReached).toBe(false);
  expect(report.steps[0]).toMatchObject({
    actionOk: true,
    assertionPassed: false,
    error: "没有看到订单",
    screenshotPath: "shot.png",
  });
  expect(report.steps[1]).toMatchObject({ status: "skipped", durationMs: 0 });
  expect(report.caseAssertions).toEqual([]);
  expect(report.summary).toEqual({ passed: 0, failed: 1, skipped: 1 });
});

test("断言工具没跑完时不记成条件不成立", async () => {
  const { tools } = createTools({
    assert: async () => ({ ok: false, error: "操作超时", durationMs: 4 }),
  });
  const report = await executorOf(tools).run(
    approved([step("submit", { type: "click", target: { role: "button", name: "提交" } }, [urlAssertion])]),
  );
  expect(report.steps[0]).toMatchObject({ actionOk: true, error: "操作超时" });
  expect(report.steps[0]?.assertionPassed).toBeUndefined();
  expect(report.steps[0]?.assertions[0]).toMatchObject({ ok: false, error: "操作超时" });
});

test("动作抛错只执行一次，点击成功也不算业务通过", async () => {
  let clicks = 0;
  const { tools } = createTools({
    click: async () => {
      clicks += 1;
      throw new Error("元素找不到");
    },
  });
  const report = await executorOf(tools).run(
    approved([step("submit", { type: "click", target: { role: "button", name: "提交" } })]),
  );
  expect(clicks).toBe(1);
  expect(report).toMatchObject({ status: "failed", goalReached: false, error: "元素找不到" });
  expect(report.steps[0]?.actionOk).toBe(false);
  expect(report.steps[0]?.assertionPassed).toBeUndefined();
});

test("没有断言时，步骤做完也不算通过", async () => {
  const { calls, tools } = createTools();
  const report = await executorOf(tools).run(approved([step("open", { type: "navigate", url: "/orders" })]));
  expect(calls).toContain("navigate /orders");
  expect(report).toMatchObject({ status: "failed", goalReached: false, error: "通过需要至少一条断言" });
  expect(report.summary.passed).toBe(1);
});

test("步骤都过了，用例级断言失败仍算失败", async () => {
  const { tools } = createTools({
    assert: async (assertion) =>
      assertion.type === "title" ? done({ passed: false, error: "标题不对" }) : done({ passed: true }),
  });
  const report = await executorOf(tools).run(
    approved(
      [step("open", { type: "navigate", url: "/orders" }, [urlAssertion])],
      [{ type: "title", expected: "订单" }],
    ),
  );
  expect(report.status).toBe("failed");
  expect(report.summary).toEqual({ passed: 1, failed: 0, skipped: 0 });
  expect(report.caseAssertions[0]).toMatchObject({ ok: true, passed: false, error: "标题不对" });
});

test("找不到上传文件时不调用上传", async () => {
  const { calls, tools } = createTools();
  const report = await new E2EExecutor({ tools, resolveFile: () => undefined }).run(
    approved(
      [step("file", { type: "upload", target: { css: "input" }, fileId: "invoice" })],
      [urlAssertion],
    ),
  );
  expect(calls.some((call) => call.startsWith("upload"))).toBe(false);
  expect(report.steps[0]).toMatchObject({ actionOk: false, error: "找不到上传文件：invoice" });
  expect(report.caseAssertions).toEqual([]);
});

test("未通过的用例不会碰到浏览器", async () => {
  const { calls, tools } = createTools();
  const executor = new E2EExecutor({ tools });
  const draft = createDraftCase({
    id: "case-1",
    projectId: "proj-1",
    name: "创建订单",
    origin: "document",
    sourceDocumentIds: ["doc-1"],
    steps: [step("open", { type: "navigate", url: "/orders" })],
  });
  await expect(executor.run(draft)).rejects.toThrow("只能执行审核通过的用例");
  await expect(executor.run(deprecateCase(approveCase(draft)))).rejects.toThrow("只能执行审核通过的用例");
  await expect(executor.run({} as TestCase)).rejects.toThrow();
  expect(calls).toEqual([]);
});

test("开始前取消不会调用工具", async () => {
  const { calls, tools } = createTools();
  const report = await new E2EExecutor({ tools, signal: AbortSignal.abort(), createId: () => "run-cancel" }).run(
    approved([step("open", { type: "navigate", url: "/orders" }, [urlAssertion])]),
  );
  expect(calls).toEqual([]);
  expect(report).toMatchObject({
    id: "run-cancel",
    status: "cancelled",
    goalReached: false,
    error: "操作已取消",
    summary: { passed: 0, failed: 0, skipped: 1 },
  });
});

test("一步结束后取消，后面的步骤跳过", async () => {
  const controller = new AbortController();
  const { calls, tools } = createTools({
    screenshot: async () => {
      controller.abort();
      return doneWith({ path: "shot.png" });
    },
  });
  const report = await new E2EExecutor({ tools, signal: controller.signal }).run(
    approved([
      step("open", { type: "navigate", url: "/orders" }, [urlAssertion]),
      step("submit", { type: "click", target: { role: "button", name: "提交" } }),
    ]),
  );
  expect(calls.filter((call) => call !== "screenshot")).toEqual(["navigate /orders", "assert url"]);
  expect(report.status).toBe("cancelled");
  expect(report.steps[0]?.status).toBe("passed");
  expect(report.steps[1]).toMatchObject({ status: "skipped" });
  expect(report.caseAssertions).toEqual([]);
});

test("工具返回取消时，整次执行记成取消", async () => {
  const { tools } = createTools({
    click: async () => ({ ok: false, error: "操作已取消", durationMs: 1 }),
  });
  const report = await executorOf(tools).run(
    approved([
      step("submit", { type: "click", target: { role: "button", name: "提交" } }, [urlAssertion]),
      step("next", { type: "navigate", url: "/next" }),
    ]),
  );
  expect(report.status).toBe("cancelled");
  expect(report.steps[0]).toMatchObject({ status: "failed", actionOk: false, error: "操作已取消" });
  expect(report.steps[1]?.status).toBe("skipped");
});

test("写回定位进报告，截图失败不改断言结论", async () => {
  const { tools } = createTools({
    click: async () => done({ resolved: { role: "button", name: "提交" } }),
    screenshot: async () => ({ ok: false, error: "截图失败", durationMs: 1 }),
  });
  const report = await executorOf(tools).run(
    approved([step("submit", { type: "click", target: { role: "button", name: "提交" } }, [urlAssertion])]),
  );
  expect(report.status).toBe("passed");
  expect(report.steps[0]?.resolved).toEqual({ role: "button", name: "提交" });
  expect(report.steps[0]?.screenshotError).toBe("截图失败");
  expect(report.steps[0]?.assertionPassed).toBe(true);
});

test("网络日志停在收集那一刻，收集失败不推翻通过", async () => {
  const network = [{ url: "https://example.test/orders", method: "POST", resourceType: "fetch", status: 201 }];
  const { tools } = createTools();
  const passing = new E2EExecutor({
    tools,
    collectEvidence: () => ({ network, console: [{ type: "log", text: "ok", url: "https://example.test/orders" }] }),
  });
  const report = await passing.run(approved([step("open", { type: "navigate", url: "/orders" }, [urlAssertion])]));
  network.push({ url: "https://example.test/later", method: "GET", resourceType: "fetch", status: 500 });
  expect(report.network).toHaveLength(1);
  expect(report.console).toHaveLength(1);

  const broken = new E2EExecutor({
    tools,
    collectEvidence: () => {
      throw new Error("日志读失败");
    },
  });
  const failedEvidence = await broken.run(approved([step("open", { type: "navigate", url: "/orders" }, [urlAssertion])]));
  expect(failedEvidence.status).toBe("passed");
  expect(failedEvidence.evidenceError).toBe("日志读失败");
});

test("同一次执行器可以连跑两条用例", async () => {
  const ids: string[] = [];
  const { tools } = createTools();
  const executor = new E2EExecutor({
    tools,
    createId: () => {
      const id = `run-${ids.length + 1}`;
      ids.push(id);
      return id;
    },
  });
  const testCase = approved([step("open", { type: "navigate", url: "/orders" }, [urlAssertion])]);
  const first = await executor.run(testCase);
  const second = await executor.run(testCase);
  expect([first.id, second.id]).toEqual(["run-1", "run-2"]);
});

test("耗时按注入的时钟计算", async () => {
  let tick = Date.parse("2026-01-01T00:00:00.000Z");
  const { tools } = createTools({
    navigate: async () => {
      tick += 25;
      return done();
    },
  });
  const report = await new E2EExecutor({ tools, now: () => new Date(tick), createId: () => "run-1" }).run(
    approved([step("open", { type: "navigate", url: "/orders" }, [urlAssertion])]),
  );
  expect(report.startedAt).toBe("2026-01-01T00:00:00.000Z");
  expect(report.durationMs).toBe(25);
  expect(report.steps[0]?.durationMs).toBe(25);
});

test("空的执行 id 和空 commit 不能开始", async () => {
  const { calls, tools } = createTools();
  expect(() => new E2EExecutor({ tools, gitCommitSha: "" })).toThrow("gitCommitSha 不能是空字符串");
  const executor = new E2EExecutor({ tools, createId: () => "" });
  await expect(executor.run(approved([step("open", { type: "navigate", url: "/orders" })]))).rejects.toThrow(
    "createId 必须返回非空字符串",
  );
  expect(calls).toEqual([]);
});

function executorOf(tools: ExecutorTools): E2EExecutor {
  return new E2EExecutor({ tools, createId: () => "run-1" });
}
