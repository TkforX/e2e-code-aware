import type { LocatorTarget, ToolResult } from "../types.ts";
import type { ToolContext } from "./context.ts";

export const AMBIGUOUS_TARGET_ERROR = "定位到了多个元素，改用快照 ref";

export function operation(ctx: ToolContext): { timeout: number; signal: AbortSignal } {
  return { timeout: ctx.timeoutMs, signal: ctx.signal };
}

export function unavailable<T>(ctx: ToolContext): ToolResult<T> | undefined {
  if (ctx.signal.aborted) return failure<T>("操作已取消");
  if (ctx.isClosed()) return failure<T>("浏览器已关闭");
  return undefined;
}

/** 失败结果没有 data。T 只是为了能放进声明了成功数据类型的函数里。 */
export function failure<T = never>(error: string, durationMs = 0): ToolResult<T> {
  return { ok: false, error, durationMs };
}

export function elapsed(started: number): number {
  return Date.now() - started;
}

export function issueMessage(error: { issues: { message: string }[] }): string {
  return error.issues.map((issue) => issue.message).find(Boolean) ?? "参数不正确";
}

export function parse<T>(
  schema: {
    safeParse: (
      value: unknown,
    ) => { success: true; data: T } | { success: false; error: { issues: { message: string }[] } };
  },
  value: unknown,
): { ok: true; data: T } | { ok: false; result: ToolResult<never> } {
  const parsed = schema.safeParse(value);
  if (!parsed.success) return { ok: false, result: failure(issueMessage(parsed.error)) };
  return { ok: true, data: parsed.data };
}

export function runAction<T>(
  ctx: ToolContext,
  run: () => Promise<T>,
  resolved?: LocatorTarget,
): Promise<ToolResult<T>> {
  return runObserved(ctx, run, resolved, false);
}

/** 打开、后退、前进、刷新都会换成文档。地址字符串没变也要丢掉上一份快照。 */
export function runNavigation<T>(ctx: ToolContext, run: () => Promise<T>): Promise<ToolResult<T>> {
  return runObserved(ctx, run, undefined, true);
}

export function actionError(ctx: ToolContext, error: unknown): string {
  if (ctx.signal.aborted) return "操作已取消";
  const raw = errorText(error);
  if (/aria-ref/i.test(raw) && /timeout/i.test(raw)) return "这个 ref 已经失效，请重新快照";
  if (/timeout/i.test(raw)) return "操作超时";
  if (isAmbiguousTarget(raw)) return AMBIGUOUS_TARGET_ERROR;
  if (isBrowserClosed(raw)) return "浏览器已关闭";
  const line = raw.split("\n").find((item) => item.trim())?.trim();
  return line || "浏览器操作失败";
}

/** Playwright 命中多个元素时的原文。动作和断言都把它当成工具失败。 */
export function isAmbiguousTarget(raw: string): boolean {
  return /strict mode violation/i.test(raw);
}

/** 页面、上下文或浏览器已经关掉。 */
export function isBrowserClosed(raw: string): boolean {
  return /has been closed|Target closed|Browser closed/i.test(raw);
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function waitForMs(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.reject(new Error("操作已取消"));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error("操作已取消"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

async function runObserved<T>(
  ctx: ToolContext,
  run: () => Promise<T>,
  resolved: LocatorTarget | undefined,
  navigation: boolean,
): Promise<ToolResult<T>> {
  const blocked = unavailable<T>(ctx);
  if (blocked) return blocked;
  const started = Date.now();
  let before: string | undefined;
  try {
    before = ctx.getPage().url();
    const data = await run();
    if (navigation) ctx.forgetSnapshot();
    noteMove(ctx, before);
    return succeed(started, data, resolved);
  } catch (error) {
    if (before !== undefined) noteMove(ctx, before);
    return failure<T>(actionError(ctx, error), elapsed(started));
  }
}

function succeed<T>(started: number, data: T, resolved?: LocatorTarget): ToolResult<T> {
  const durationMs = elapsed(started);
  if (data === undefined) {
    return resolved ? { ok: true, durationMs, resolved } : { ok: true, durationMs };
  }
  return resolved ? { ok: true, data, durationMs, resolved } : { ok: true, data, durationMs };
}

/** 地址自己变了，说明这次操作离开了上一份快照。显式导航即使地址没变也会先 forgetSnapshot。 */
function noteMove(ctx: ToolContext, before: string): void {
  let moved = true;
  try {
    moved = ctx.getPage().url() !== before;
  } catch {
    moved = true;
  }
  if (moved) ctx.forgetSnapshot();
}
