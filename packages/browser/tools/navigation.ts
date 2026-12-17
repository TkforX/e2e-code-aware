import { z } from "zod";
import type { ToolContext } from "../runtime/context.ts";
import { operation, parse, runAction, runNavigation, waitForMs } from "../runtime/execute.ts";
import { waitConditionSchema, type NavigateData, type ToolResult, type WaitCondition } from "../types.ts";
import { withTarget } from "./target.ts";

const addressSchema = z.string().min(1, "地址不能为空");

export function navigate(ctx: ToolContext, url: string): Promise<ToolResult<NavigateData>> {
  const parsed = parse(addressSchema, url);
  if (parsed.ok === false) return Promise.resolve(parsed.result);
  return runNavigation(ctx, () => open(ctx, (page) => page.goto(parsed.data, operation(ctx))));
}

export function goBack(ctx: ToolContext): Promise<ToolResult<NavigateData>> {
  return moveHistory(ctx, "back");
}

export function goForward(ctx: ToolContext): Promise<ToolResult<NavigateData>> {
  return moveHistory(ctx, "forward");
}

export function reload(ctx: ToolContext): Promise<ToolResult<NavigateData>> {
  return runNavigation(ctx, async () => {
    const page = ctx.getPage();
    const response = await page.reload(operation(ctx));
    if (response === null && page.url() === "about:blank") throw new Error("页面还没打开");
    return current(page, response);
  });
}

export function wait(ctx: ToolContext, condition: WaitCondition): Promise<ToolResult> {
  const parsed = parse(waitConditionSchema, condition);
  if (parsed.ok === false) return Promise.resolve(parsed.result);
  const value = parsed.data;
  if (value.type === "timeout") return runAction(ctx, () => waitForMs(value.ms, ctx.signal));
  if (value.type === "visible") {
    return withTarget(ctx, value.target, (locator) => locator.waitFor({ state: "visible", ...operation(ctx) }));
  }
  // 地址变了之后，runAction 会丢掉上一份快照。
  return runAction(ctx, () => ctx.getPage().waitForURL((url) => url.href.includes(value.expected), operation(ctx)));
}

function moveHistory(ctx: ToolContext, direction: "back" | "forward"): Promise<ToolResult<NavigateData>> {
  const empty = direction === "back" ? "没有可以返回的页面" : "没有可以前进的页面";
  return runNavigation(ctx, async () => {
    const page = ctx.getPage();
    const before = page.url();
    const response = direction === "back" ? await page.goBack(operation(ctx)) : await page.goForward(operation(ctx));
    if (response === null && page.url() === before) throw new Error(empty);
    return current(page, response);
  });
}

async function open(
  ctx: ToolContext,
  go: (page: ReturnType<ToolContext["getPage"]>) => Promise<{ status(): number } | null>,
): Promise<NavigateData> {
  const page = ctx.getPage();
  const response = await go(page);
  return current(page, response);
}

function current(page: { url(): string }, response: { status(): number } | null): NavigateData {
  return { url: page.url(), status: response?.status() ?? null };
}
