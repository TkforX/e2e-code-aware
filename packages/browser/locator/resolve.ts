import type { Locator } from "playwright";
import type { ToolContext } from "../runtime/context.ts";
import type { LocatorTarget } from "../types.ts";
import { resolveLocator, visualOnly } from "./target.ts";
import { findVisualBox } from "./visual.ts";
import { visualLocator } from "./visualLocator.ts";

/** 前面几项能定位时直接用。只剩 visual 时按模板截图匹配。 */
export async function locateTarget(ctx: ToolContext, target: LocatorTarget): Promise<Locator> {
  const image = visualOnly(target);
  if (!image) return resolveLocator(ctx.getPage(), target);
  const box = await findVisualBox(ctx.getPage(), image, ctx.visualRoot);
  return visualLocator(ctx.getPage(), box);
}
