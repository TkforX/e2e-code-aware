import { expect, test } from "vitest";
import { z } from "zod";
import { ToolExecutor } from "./executor.ts";
import { defineTool, ToolRegistry, type ToolRunContext } from "./registry.ts";

test("未知工具和非法参数不会执行", async () => {
  let ran = false;
  const executor = executorWith(async () => {
    ran = true;
    return "ok";
  });
  const missing = await executor.execute({ id: "1", name: "missing", input: {} }, new AbortController().signal);
  const invalid = await executor.execute({ id: "2", name: "echo", input: {} }, new AbortController().signal);
  expect(ran).toBe(false);
  expect(missing).toMatchObject({ ok: false, error: "没有这个工具：missing", durationMs: 0 });
  expect(invalid).toMatchObject({ ok: false, durationMs: 0 });
  expect(invalid.error).toContain("text");
});

test("工具抛错只记录一次，不重试", async () => {
  let calls = 0;
  const executor = executorWith(async () => {
    calls += 1;
    throw new Error("页面没有打开");
  });
  const result = await executor.execute({ id: "1", name: "echo", input: { text: "hi" } }, new AbortController().signal);
  expect(calls).toBe(1);
  expect(result).toMatchObject({ ok: false, error: "页面没有打开" });
});

test("已经取消时不调用工具", async () => {
  let ran = false;
  const executor = executorWith(async () => {
    ran = true;
  });
  const signal = AbortSignal.abort();
  const result = await executor.execute({ id: "1", name: "echo", input: { text: "hi" } }, signal);
  expect(ran).toBe(false);
  expect(result).toMatchObject({ ok: false, error: "操作已取消", durationMs: 0 });
});

test("工具一直不返回时，调度侧超时", async () => {
  const executor = executorWith(
    (input, ctx) => new Promise((resolve) => ctx.signal.addEventListener("abort", () => resolve(input))),
    20,
  );
  const result = await executor.execute({ id: "1", name: "echo", input: { text: "hi" } }, new AbortController().signal);
  expect(result).toMatchObject({ ok: false, error: "操作超时" });
});

function executorWith(
  execute: (input: { text: string }, ctx: ToolRunContext) => Promise<unknown>,
  timeoutMs = 1_000,
): ToolExecutor {
  const registry = new ToolRegistry();
  registry.register(
    defineTool({
      name: "echo",
      description: "回声",
      input: z.object({ text: z.string().min(1, "text 不能为空") }),
      execute,
    }),
  );
  return new ToolExecutor(registry, { timeoutMs });
}
