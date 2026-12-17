import { access } from "node:fs/promises";
import type { Locator } from "playwright";
import { z } from "zod";
import type { ToolContext } from "../runtime/context.ts";
import { failure, operation, parse, runAction, unavailable } from "../runtime/execute.ts";
import {
  clickOptionsSchema,
  scrollActionSchema,
  selectValueSchema,
  type ClickOptions,
  type LocatorTarget,
  type ScrollAction,
  type ToolResult,
} from "../types.ts";
import { withTarget } from "./target.ts";

const keySchema = z.string().min(1, "按键不能为空");
const fileSchema = z.string().min(1, "文件路径不能为空");

export function click(ctx: ToolContext, target: LocatorTarget, options?: ClickOptions): Promise<ToolResult> {
  const parsedOptions = parse(clickOptionsSchema, options ?? {});
  if (parsedOptions.ok === false) return Promise.resolve(parsedOptions.result);
  const { button, clickCount } = parsedOptions.data;
  return withTarget(ctx, target, (locator) =>
    clickLocator(ctx, locator, {
      ...operation(ctx),
      ...(button ? { button } : {}),
      ...(clickCount ? { clickCount } : {}),
    }),
  );
}

export function hover(ctx: ToolContext, target: LocatorTarget): Promise<ToolResult> {
  return withTarget(ctx, target, (locator) => locator.hover(operation(ctx)));
}

export function fill(ctx: ToolContext, target: LocatorTarget, value: string): Promise<ToolResult> {
  if (typeof value !== "string") return Promise.resolve(failure("填写内容必须是字符串"));
  return withTarget(ctx, target, (locator) => locator.fill(value, operation(ctx)));
}

export function typeText(ctx: ToolContext, target: LocatorTarget, value: string): Promise<ToolResult> {
  if (typeof value !== "string" || value.length === 0) return Promise.resolve(failure("输入内容不能为空"));
  return withTarget(ctx, target, (locator) => locator.pressSequentially(value, operation(ctx)));
}

export function press(ctx: ToolContext, key: string, target?: LocatorTarget): Promise<ToolResult> {
  const parsed = parse(keySchema, key);
  if (parsed.ok === false) return Promise.resolve(parsed.result);
  if (!target) {
    // keyboard.press 没有 signal。按键很快，取消只在进入前检查。
    return runAction(ctx, () => ctx.getPage().keyboard.press(parsed.data));
  }
  return withTarget(ctx, target, (locator) => locator.press(parsed.data, operation(ctx)));
}

export function setChecked(ctx: ToolContext, target: LocatorTarget, checked: boolean): Promise<ToolResult> {
  return withTarget(ctx, target, (locator) =>
    checked ? locator.check(operation(ctx)) : locator.uncheck(operation(ctx)),
  );
}

export function select(ctx: ToolContext, target: LocatorTarget, value: string | readonly string[]): Promise<ToolResult> {
  const values = parse(selectValueSchema, value);
  if (values.ok === false) return Promise.resolve(values.result);
  const option = Array.isArray(values.data) ? [...values.data] : values.data;
  return withTarget(ctx, target, (locator) => locator.selectOption(option, operation(ctx)));
}

export async function upload(ctx: ToolContext, target: LocatorTarget, filePath: string): Promise<ToolResult> {
  const file = await existingFile(filePath);
  if (file.ok === false) return file.result;
  return withTarget(ctx, target, (locator) => locator.setInputFiles(file.path, operation(ctx)));
}

export async function expectFile(ctx: ToolContext, filePath: string): Promise<ToolResult<{ armed: true }>> {
  const blocked = unavailable<{ armed: true }>(ctx);
  if (blocked) return blocked;
  const file = await existingFile(filePath);
  if (file.ok === false) return failure(file.result.error ?? "文件不存在");
  ctx.armFileChooser(file.path);
  return { ok: true, data: { armed: true }, durationMs: 0 };
}

export function scroll(ctx: ToolContext, action: ScrollAction): Promise<ToolResult> {
  const parsed = parse(scrollActionSchema, action);
  if (parsed.ok === false) return Promise.resolve(parsed.result);
  const value = parsed.data;
  if (value.type === "intoView") {
    return withTarget(ctx, value.target, (locator) => locator.scrollIntoViewIfNeeded(operation(ctx)));
  }
  const amount = value.amount ?? 480;
  const delta = value.direction === "down" ? amount : -amount;
  return runAction(ctx, () => ctx.getPage().mouse.wheel(0, delta));
}

async function clickLocator(ctx: ToolContext, locator: Locator, options: Parameters<Locator["click"]>[0]): Promise<void> {
  const filePath = ctx.takeArmedFile();
  if (!filePath) {
    await locator.click(options);
    return;
  }
  // 文件框事件发生在 click 的 Promise 结束之后，所以要先等事件，再点。
  const chooserPromise = ctx.getPage().waitForEvent("filechooser", operation(ctx));
  chooserPromise.catch(() => {});
  await locator.click(options);
  await (await chooserPromise).setFiles(filePath);
}

async function existingFile(filePath: string): Promise<{ ok: true; path: string } | { ok: false; result: ToolResult }> {
  const parsed = parse(fileSchema, filePath);
  if (parsed.ok === false) return { ok: false, result: parsed.result };
  try {
    await access(parsed.data);
  } catch {
    return { ok: false, result: failure(`文件不存在：${parsed.data}`) };
  }
  return { ok: true, path: parsed.data };
}
