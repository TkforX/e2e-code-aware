import type { Locator } from "playwright";
import { locateTarget } from "../locator/resolve.ts";
import { reusableTarget } from "../locator/target.ts";
import type { ToolContext } from "../runtime/context.ts";
import { failure, parse, runAction, unavailable } from "../runtime/execute.ts";
import { locatorTargetSchema, type LocatorTarget, type ToolResult } from "../types.ts";

export function withTarget<T>(
  ctx: ToolContext,
  target: LocatorTarget,
  run: (locator: Locator) => Promise<T>,
): Promise<ToolResult<T>> {
  const parsed = parse(locatorTargetSchema, target);
  if (parsed.ok === false) return Promise.resolve(failure<T>(parsed.result.error ?? "参数不正确"));
  const blocked = unavailable<T>(ctx);
  if (blocked) return Promise.resolve(blocked);
  const unknown = unknownRef(ctx, parsed.data);
  if (unknown) return Promise.resolve(failure<T>(unknown));
  return runAction(ctx, async () => run(await locateTarget(ctx, parsed.data)), resolvedFor(ctx, parsed.data));
}

export function unknownRef(ctx: ToolContext, target: LocatorTarget): string | undefined {
  if (!target.ref) return undefined;
  if (ctx.lookupRef(target.ref)) return undefined;
  return "这个 ref 不在最近一次快照里，请重新快照";
}

export function resolvedFor(ctx: ToolContext, target: LocatorTarget): LocatorTarget | undefined {
  if (target.ref) return ctx.lookupRef(target.ref)?.target;
  return reusableTarget(target);
}
