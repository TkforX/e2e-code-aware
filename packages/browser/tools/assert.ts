import { isAbsolute, resolve } from "node:path";
import Database from "better-sqlite3";
import type { Locator } from "playwright";
import { locateTarget } from "../locator/resolve.ts";
import { describeTarget } from "../locator/target.ts";
import { imagesMatch } from "../locator/visual.ts";
import type { ToolContext } from "../runtime/context.ts";
import {
  AMBIGUOUS_TARGET_ERROR,
  elapsed,
  errorText,
  failure,
  isAmbiguousTarget,
  isBrowserClosed,
  issueMessage,
  operation,
  unavailable,
  waitForMs,
} from "../runtime/execute.ts";
import { assertionSchema, type Assertion, type LocatorTarget, type ToolResult } from "../types.ts";
import { unknownRef } from "./target.ts";

export async function assert(ctx: ToolContext, assertion: Assertion): Promise<ToolResult> {
  const blocked = unavailable(ctx);
  if (blocked) return blocked;
  const parsed = assertionSchema.safeParse(assertion);
  if (!parsed.success) return failure(issueMessage(parsed.error));
  const value = parsed.data;
  if ("target" in value && value.target) {
    const unknown = unknownRef(ctx, value.target);
    if (unknown) return failure(unknown);
  }
  switch (value.type) {
    case "url":
      return expectCondition(ctx, () => waitForAddress(ctx, value.expected, value.match ?? "contains"), () =>
        addressMismatch(ctx, value.expected, value.match ?? "contains"),
      );
    case "title":
      return expectCondition(
        ctx,
        () =>
          ctx.getPage().waitForFunction(
            (text: string) => {
              const title = (globalThis as { document?: { title: string } }).document?.title ?? "";
              return title.includes(text);
            },
            value.expected,
            operation(ctx),
          ),
        async () => `当前标题是「${await ctx.getPage().title()}」，期望包含「${value.expected}」`,
      );
    case "visible":
      return expectState(ctx, value.target, "visible", () => `没有看到${describeTarget(value.target)}`);
    case "hidden":
      return expectState(ctx, value.target, "hidden", () => `${describeTarget(value.target)}仍然可见`);
    case "text":
      return expectCondition(ctx, () => waitForText(ctx, value.expected, value.target), () =>
        value.target
          ? `${describeTarget(value.target)}里没有文本「${value.expected}」`
          : `没有看到文本「${value.expected}」`,
      );
    case "value":
      return assertValue(ctx, value.target, value.expected);
    case "checked":
      return assertChecked(ctx, value.target, value.expected);
    case "api":
      return assertApi(ctx, value.url, value.status, value.method);
    case "database":
      return assertDatabase(ctx, value.sql, value.expected, value.file);
    case "dom":
      return assertDom(ctx, value.expected, value.target);
    case "visual":
      return assertVisual(ctx, value.expected, value.target);
    case "model":
      return assertModel(ctx, value.expected);
    default: {
      const unreachable: never = value;
      return unreachable;
    }
  }
}

function expectState(
  ctx: ToolContext,
  target: LocatorTarget,
  state: "visible" | "hidden",
  message: () => string,
): Promise<ToolResult> {
  return expectCondition(
    ctx,
    async () => (await locateTarget(ctx, target)).waitFor({ state, ...operation(ctx) }),
    message,
  );
}

async function assertValue(ctx: ToolContext, target: LocatorTarget, expected: string): Promise<ToolResult> {
  const started = Date.now();
  try {
    const locator = await locateTarget(ctx, target);
    await locator.waitFor({ state: "attached", ...operation(ctx) });
    const actual = await locator.inputValue(operation(ctx));
    if (actual === expected) return { ok: true, passed: true, durationMs: elapsed(started) };
    const secret = (await locator.getAttribute("type")) === "password";
    const error = secret ? "密码和期望不一致" : `当前值是「${actual}」，期望「${expected}」`;
    return { ok: true, passed: false, error, durationMs: elapsed(started) };
  } catch (error) {
    return finishCheck(ctx, started, error, () => `没有读到${describeTarget(target)}的值`);
  }
}

async function assertChecked(ctx: ToolContext, target: LocatorTarget, expected: boolean): Promise<ToolResult> {
  const started = Date.now();
  const message = () => (expected ? `${describeTarget(target)}没有被勾选` : `${describeTarget(target)}仍然被勾选`);
  let locator: Locator;
  try {
    locator = await locateTarget(ctx, target);
    await locator.waitFor({ state: "attached", ...operation(ctx) });
  } catch (error) {
    return finishCheck(ctx, started, error, () => `没有看到${describeTarget(target)}`);
  }
  const deadline = started + ctx.timeoutMs;
  try {
    while (Date.now() <= deadline) {
      if (ctx.signal.aborted) return { ok: false, error: "操作已取消", durationMs: elapsed(started) };
      if ((await locator.isChecked()) === expected) return { ok: true, passed: true, durationMs: elapsed(started) };
      await waitForMs(50, ctx.signal);
    }
  } catch (error) {
    if (ctx.signal.aborted) return { ok: false, error: "操作已取消", durationMs: elapsed(started) };
    if (/checkbox or radio/i.test(errorText(error))) {
      return { ok: false, error: "目标不是 checkbox 或 radio", durationMs: elapsed(started) };
    }
    return finishCheck(ctx, started, error, message);
  }
  return { ok: true, passed: false, error: message(), durationMs: elapsed(started) };
}

async function expectCondition(
  ctx: ToolContext,
  run: () => Promise<unknown>,
  message: () => string | Promise<string>,
): Promise<ToolResult> {
  const started = Date.now();
  try {
    await run();
    return { ok: true, passed: true, durationMs: elapsed(started) };
  } catch (error) {
    return finishCheck(ctx, started, error, message);
  }
}

/**
 * 断言函数抛错，多数是条件没满足，这时工具本身已经跑完。
 * 页面被关掉、定位命中多个元素，才算工具没做完。
 */
async function finishCheck(
  ctx: ToolContext,
  started: number,
  error: unknown,
  message: () => string | Promise<string>,
): Promise<ToolResult> {
  const durationMs = elapsed(started);
  if (ctx.signal.aborted) return { ok: false, error: "操作已取消", durationMs };
  const raw = errorText(error);
  if (isBrowserClosed(raw)) return { ok: false, error: "浏览器已关闭", durationMs };
  if (isAmbiguousTarget(raw)) return { ok: false, error: AMBIGUOUS_TARGET_ERROR, durationMs };
  try {
    return { ok: true, passed: false, error: await message(), durationMs };
  } catch {
    return { ok: true, passed: false, error: "断言不成立", durationMs };
  }
}

async function waitForAddress(ctx: ToolContext, expected: string, match: "exact" | "contains"): Promise<void> {
  const matches = (url: URL) => (match === "exact" ? url.href === expected : url.href.includes(expected));
  await ctx.getPage().waitForURL(matches, operation(ctx));
}

function addressMismatch(ctx: ToolContext, expected: string, match: "exact" | "contains"): string {
  const relation = match === "exact" ? "等于" : "包含";
  let url = "";
  try {
    url = ctx.getPage().url();
  } catch {
    url = "";
  }
  return `当前地址是「${url}」，期望${relation}「${expected}」`;
}

async function waitForText(ctx: ToolContext, expected: string, target?: LocatorTarget): Promise<void> {
  const page = ctx.getPage();
  if (!target) {
    await page.getByText(expected).first().waitFor({ state: "visible", ...operation(ctx) });
    return;
  }
  await (await locateTarget(ctx, target)).filter({ hasText: expected }).waitFor({ state: "visible", ...operation(ctx) });
}

async function assertApi(ctx: ToolContext, url: string, status: number, method?: string): Promise<ToolResult> {
  const started = Date.now();
  const deadline = started + ctx.timeoutMs;
  while (Date.now() <= deadline) {
    if (ctx.signal.aborted) return { ok: false, error: "操作已取消", durationMs: elapsed(started) };
    const hit = ctx.networkLog().find((entry) => entry.url.includes(url) && (!method || entry.method === method));
    if (hit?.status !== undefined) {
      if (hit.status === status) return { ok: true, passed: true, durationMs: elapsed(started) };
      return {
        ok: true,
        passed: false,
        error: `接口 ${hit.url} 的状态是 ${hit.status}，期望 ${status}`,
        durationMs: elapsed(started),
      };
    }
    await waitForMs(50, ctx.signal);
  }
  return { ok: true, passed: false, error: `没有看到接口 ${url}`, durationMs: elapsed(started) };
}

function assertDatabase(ctx: ToolContext, sql: string, expected: string, file?: string): ToolResult {
  const started = Date.now();
  const path = file ?? ctx.databasePath;
  if (!path) return failure("没有数据库文件", elapsed(started));
  if (!/^\s*select\b/i.test(sql) || sql.includes(";")) return failure("数据库断言只接受一条 SELECT", elapsed(started));
  const resolved = isAbsolute(path) ? path : resolve(ctx.visualRoot ?? process.cwd(), path);
  let db: Database.Database | undefined;
  try {
    db = new Database(resolved, { readonly: true, fileMustExist: true });
    const row = db.prepare(sql).get() as Record<string, unknown> | undefined;
    const actual = row ? String(Object.values(row)[0] ?? "") : "";
    if (actual === expected) return { ok: true, passed: true, durationMs: elapsed(started) };
    return { ok: true, passed: false, error: `查询结果是「${actual}」，期望「${expected}」`, durationMs: elapsed(started) };
  } catch (error) {
    return failure(error instanceof Error ? error.message : "数据库查询失败", elapsed(started));
  } finally {
    db?.close();
  }
}

async function assertDom(ctx: ToolContext, expected: string, target?: LocatorTarget): Promise<ToolResult> {
  return expectCondition(
    ctx,
    async () => {
      const text = target
        ? await (await locateTarget(ctx, target)).innerText(operation(ctx))
        : await ctx.getPage().locator("body").innerText(operation(ctx));
      if (!text.includes(expected)) throw new Error("dom mismatch");
    },
    () => (target ? `${describeTarget(target)}的 DOM 里没有「${expected}」` : `页面 DOM 里没有「${expected}」`),
  );
}

async function assertVisual(ctx: ToolContext, expected: string, target?: LocatorTarget): Promise<ToolResult> {
  const started = Date.now();
  try {
    const path = ctx.nextScreenshotPath();
    if (target) await (await locateTarget(ctx, target)).screenshot({ path, ...operation(ctx) });
    else await ctx.getPage().screenshot({ path, ...operation(ctx) });
    const matched = await imagesMatch(path, expected, ctx.visualRoot);
    if (matched) return { ok: true, passed: true, durationMs: elapsed(started) };
    return { ok: true, passed: false, error: `截图和「${expected}」不一致`, durationMs: elapsed(started) };
  } catch (error) {
    return finishCheck(ctx, started, error, () => `没有完成视觉对比「${expected}」`);
  }
}

async function assertModel(ctx: ToolContext, expected: string): Promise<ToolResult> {
  const started = Date.now();
  if (!ctx.judge) return failure("没有配置模型，不能做模型判断", elapsed(started));
  try {
    const screenshotPath = ctx.nextScreenshotPath();
    await ctx.getPage().screenshot({ path: screenshotPath, ...operation(ctx) });
    const passed = await ctx.judge({ expected, screenshotPath, url: ctx.getPage().url() });
    if (passed) return { ok: true, passed: true, durationMs: elapsed(started) };
    return { ok: true, passed: false, error: `模型判断不满足「${expected}」`, durationMs: elapsed(started) };
  } catch (error) {
    return finishCheck(ctx, started, error, () => "模型判断没有做完");
  }
}
