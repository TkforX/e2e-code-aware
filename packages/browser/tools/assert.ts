import type { Locator } from "playwright";
import { describeTarget, resolveLocator } from "../locator/target.ts";
import type { ToolContext } from "../runtime/context.ts";
import {
  AMBIGUOUS_TARGET_ERROR,
  elapsed,
  errorText,
  failure,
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
    () => resolveLocator(ctx.getPage(), target).waitFor({ state, ...operation(ctx) }),
    message,
  );
}

async function assertValue(ctx: ToolContext, target: LocatorTarget, expected: string): Promise<ToolResult> {
  const started = Date.now();
  try {
    const locator = resolveLocator(ctx.getPage(), target);
    await locator.waitFor({ state: "attached", ...operation(ctx) });
    const actual = await locator.inputValue(operation(ctx));
    if (actual === expected) return { ok: true, passed: true, durationMs: elapsed(started) };
    return { ok: true, passed: false, error: `当前值是「${actual}」，期望「${expected}」`, durationMs: elapsed(started) };
  } catch (error) {
    return finishCheck(ctx, started, error, () => `没有读到${describeTarget(target)}的值`);
  }
}

async function assertChecked(ctx: ToolContext, target: LocatorTarget, expected: boolean): Promise<ToolResult> {
  const started = Date.now();
  const message = () => (expected ? `${describeTarget(target)}没有被勾选` : `${describeTarget(target)}仍然被勾选`);
  let locator: Locator;
  try {
    locator = resolveLocator(ctx.getPage(), target);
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
  if (/has been closed|Target closed|Browser closed/i.test(raw)) return { ok: false, error: "浏览器已关闭", durationMs };
  if (/strict mode violation/i.test(raw)) return { ok: false, error: AMBIGUOUS_TARGET_ERROR, durationMs };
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
  await resolveLocator(page, target).filter({ hasText: expected }).waitFor({ state: "visible", ...operation(ctx) });
}
