import type { ToolCall } from "../agent/message.ts";
import type { ToolRegistry, ToolRunContext } from "./registry.ts";

export interface ToolExecution {
  ok: boolean;
  output?: unknown;
  error?: string;
  durationMs: number;
}

const DEFAULT_TIMEOUT_MS = 30_000;

export interface ToolExecutorOptions {
  timeoutMs?: number;
}

/**
 * 校验参数、套上超时和取消，然后调用工具。
 * 失败记成结果，不向外抛，也不自动重试。提交、付款、删除这类步骤重跑一次结果就变了。
 */
export class ToolExecutor {
  private readonly timeoutMs: number;

  constructor(
    private readonly registry: ToolRegistry,
    options: ToolExecutorOptions = {},
  ) {
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    if (!Number.isInteger(timeoutMs) || timeoutMs < 1) throw new Error("timeoutMs 必须是正整数");
    this.timeoutMs = timeoutMs;
  }

  async execute(call: ToolCall, parent: AbortSignal): Promise<ToolExecution> {
    if (parent.aborted) return fail("操作已取消", 0);
    const tool = typeof call.name === "string" ? this.registry.get(call.name) : undefined;
    if (!tool) {
      const name = typeof call.name === "string" && call.name.length > 0 ? `：${call.name}` : "";
      return fail(`没有这个工具${name}`, 0);
    }
    const parsed = tool.input.safeParse(call.input ?? {});
    if (!parsed.success) return fail(issueMessage(parsed.error), 0);

    const started = Date.now();
    const timeout = AbortSignal.timeout(this.timeoutMs);
    const signal = AbortSignal.any([parent, timeout]);
    try {
      const output = await runUntilAbort(tool.execute(parsed.data, { signal } satisfies ToolRunContext), signal);
      if (parent.aborted) return fail("操作已取消", elapsed(started));
      if (timeout.aborted) return fail("操作超时", elapsed(started));
      return { ok: true, output, durationMs: elapsed(started) };
    } catch (error) {
      if (parent.aborted) return fail("操作已取消", elapsed(started));
      if (timeout.aborted) return fail("操作超时", elapsed(started));
      const message = error instanceof Error ? error.message : String(error);
      return fail(message || "工具执行失败", elapsed(started));
    }
  }
}

function fail(error: string, durationMs: number): ToolExecution {
  return { ok: false, error, durationMs };
}

function elapsed(started: number): number {
  return Date.now() - started;
}

function issueMessage(error: { issues: { message: string; path?: PropertyKey[] }[] }): string {
  const issue = error.issues.find((item) => item.message);
  if (!issue) return "参数不正确";
  const path = (issue.path ?? []).map(String).filter(Boolean).join(".");
  return path ? `${path}: ${issue.message}` : issue.message;
}

function runUntilAbort(task: Promise<unknown>, signal: AbortSignal): Promise<unknown> {
  if (signal.aborted) return Promise.reject(new Error("aborted"));
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (go: () => void) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener("abort", onAbort);
      go();
    };
    const onAbort = () => finish(() => reject(new Error("aborted")));
    signal.addEventListener("abort", onAbort, { once: true });
    task.then(
      (value) => finish(() => resolve(value)),
      (error: unknown) => finish(() => reject(error)),
    );
  });
}
