import { writeFile } from "node:fs/promises";
import type { ToolContext } from "../runtime/context.ts";
import { failure, operation, parse, runAction, unavailable } from "../runtime/execute.ts";
import {
  dialogActionSchema,
  locatorTargetSchema,
  LOG_READ_LIMIT,
  logQuerySchema,
  screenshotOptionsSchema,
  tabsActionSchema,
  type DialogAction,
  type LocatorTarget,
  type LogQuery,
  type PageInfo,
  type ReadData,
  type ScreenshotData,
  type ScreenshotOptions,
  type SnapshotData,
  type TabsAction,
  type ToolResult,
} from "../types.ts";
import { resolvedFor, unknownRef, withTarget } from "./target.ts";

export function snapshot(ctx: ToolContext): Promise<ToolResult<SnapshotData>> {
  return runAction<SnapshotData>(ctx, async () => {
    const page = ctx.getPage();
    // 只用 ai 模式。default 快照会清掉 Playwright 内部的 ref，后面 getByRef 会超时。
    const aria = await page.ariaSnapshot({ mode: "ai", ...operation(ctx) });
    const path = ctx.nextSnapshotPath();
    await writeFile(path, aria, "utf8");
    ctx.replaceRefs(aria);
    return { url: page.url(), title: await page.title(), aria, path };
  });
}

export function screenshot(ctx: ToolContext, options?: ScreenshotOptions): Promise<ToolResult<ScreenshotData>> {
  const parsed = parse(screenshotOptionsSchema, options ?? {});
  if (parsed.ok === false) return Promise.resolve(failure(parsed.result.error ?? "参数不正确"));
  return runAction<ScreenshotData>(ctx, async () => {
    const path = ctx.nextScreenshotPath();
    await ctx.getPage().screenshot({
      path,
      ...operation(ctx),
      ...(parsed.data.fullPage ? { fullPage: true } : {}),
    });
    return { path };
  });
}

export function read(ctx: ToolContext, target: LocatorTarget): Promise<ToolResult<ReadData>> {
  return withTarget<ReadData>(ctx, target, async (locator) => {
    await locator.waitFor({ state: "attached", ...operation(ctx) });
    const [text, value, checked] = await Promise.all([
      locator.innerText(operation(ctx)).catch(() => null),
      locator.inputValue(operation(ctx)).catch(() => null),
      locator.isChecked().catch(() => null),
    ]);
    return { text, value, checked };
  });
}

export function dialog(ctx: ToolContext, action: DialogAction): Promise<ToolResult<{ armed: true }>> {
  const parsed = parse(dialogActionSchema, action);
  if (parsed.ok === false) return Promise.resolve(failure(parsed.result.error ?? "参数不正确"));
  const blocked = unavailable<{ armed: true }>(ctx);
  if (blocked) return Promise.resolve(blocked);
  ctx.armDialog(parsed.data);
  return Promise.resolve({ ok: true, data: { armed: true }, durationMs: 0 });
}

export function tabs(ctx: ToolContext, action: TabsAction): Promise<ToolResult<PageInfo[]>> {
  const parsed = parse(tabsActionSchema, action);
  if (parsed.ok === false) return Promise.resolve(failure(parsed.result.error ?? "参数不正确"));
  const value = parsed.data;
  return runAction<PageInfo[]>(ctx, async () => {
    if (value.action === "list") return ctx.listPages();
    if (value.action === "select") await ctx.selectPage(value.index);
    else if (value.action === "close") await ctx.closePage(value.index);
    else await ctx.openPage(value.url);
    return ctx.listPages();
  });
}

export function readLog<T>(entries: readonly T[], query?: LogQuery): Promise<ToolResult<T[]>> {
  const parsed = parse(logQuerySchema, query ?? {});
  if (parsed.ok === false) return Promise.resolve(failure<T[]>(parsed.result.error ?? "参数不正确"));
  const limit = parsed.data.limit ?? LOG_READ_LIMIT;
  return Promise.resolve({ ok: true, data: entries.slice(-limit), durationMs: 0 });
}

export function locate(ctx: ToolContext, target: LocatorTarget): Promise<ToolResult<{ target: LocatorTarget }>> {
  const blocked = unavailable<{ target: LocatorTarget }>(ctx);
  if (blocked) return Promise.resolve(blocked);
  const parsed = parse(locatorTargetSchema, target);
  if (parsed.ok === false) return Promise.resolve(failure(parsed.result.error ?? "参数不正确"));
  const unknown = unknownRef(ctx, parsed.data);
  if (unknown) return Promise.resolve(failure(unknown));
  const resolved = resolvedFor(ctx, parsed.data);
  if (!resolved) return Promise.resolve(failure("这个元素没有可复用的定位"));
  return Promise.resolve({ ok: true, data: { target: resolved }, resolved, durationMs: 0 });
}
