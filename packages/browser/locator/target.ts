import type { Locator, Page } from "playwright";
import type { LocatorTarget } from "../types.ts";

/** 报错文案、实际点中的元素、写回用例的字段，都按这个顺序。 */
export function describeTarget(target: LocatorTarget): string {
  if (target.ref) return `引用 ${target.ref}`;
  if (target.role) {
    return target.name ? `角色 ${target.role}「${target.name}」` : `角色 ${target.role}`;
  }
  if (target.label) return `标签「${target.label}」`;
  if (target.text) return `文本「${target.text}」`;
  if (target.testId) return `testId「${target.testId}」`;
  if (target.css) return `选择器「${target.css}」`;
  if (target.visual) return `视觉「${target.visual}」`;
  return "未提供定位";
}

export function resolveLocator(page: Page, target: LocatorTarget): Locator {
  // ref 来自最近一次 ai 快照，优先级高于同时传来的 role 或 css。
  if (target.ref) return page.getByRef(target.ref);
  if (target.role) {
    // 名称用包含匹配。多个元素同时命中时 Playwright 抛 strict mode，调用方当成工具失败。
    const options = target.name ? { name: target.name } : undefined;
    return page.getByRole(target.role as Parameters<Page["getByRole"]>[0], options);
  }
  if (target.label) return page.getByLabel(target.label);
  if (target.text) return page.getByText(target.text);
  if (target.testId) return page.getByTestId(target.testId);
  if (target.css) return page.locator(target.css);
  if (target.visual) throw new Error("视觉定位要先匹配截图");
  throw new Error("定位信息为空");
}

/** 只有 visual、前面几项都空时，才走截图匹配。 */
export function visualOnly(target: LocatorTarget): string | undefined {
  if (target.ref || target.role || target.label || target.text || target.testId || target.css) return undefined;
  return target.visual;
}

/** 写回用例的定位。ref 不在这里，它过一次快照就失效。 */
export function reusableTarget(target: LocatorTarget): LocatorTarget | undefined {
  if (target.role) return target.name ? { role: target.role, name: target.name } : { role: target.role };
  if (target.label) return { label: target.label };
  if (target.text) return { text: target.text };
  if (target.testId) return { testId: target.testId };
  if (target.css) return { css: target.css };
  if (target.visual) return { visual: target.visual };
  return undefined;
}
