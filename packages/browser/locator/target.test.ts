import { expect, test } from "vitest";
import type { Page } from "playwright";
import { describeTarget, resolveLocator, reusableTarget } from "./target.ts";

test("文案按 ref、role、label、text、testId、css、visual 的顺序取第一项", () => {
  expect(describeTarget({ ref: "e3", role: "button", name: "提交", css: "#x" })).toBe("引用 e3");
  expect(describeTarget({ role: "button", name: "提交" })).toBe("角色 button「提交」");
  expect(describeTarget({ role: "button" })).toBe("角色 button");
  expect(describeTarget({ label: "姓名" })).toBe("标签「姓名」");
  expect(describeTarget({ text: "已提交" })).toBe("文本「已提交」");
  expect(describeTarget({ testId: "result" })).toBe("testId「result」");
  expect(describeTarget({ css: "#submit" })).toBe("选择器「#submit」");
  expect(describeTarget({ visual: "button.png" })).toBe("视觉「button.png」");
  expect(describeTarget({})).toBe("未提供定位");
});

test("写回用例时丢掉 ref，并只保留实际会用到的字段", () => {
  expect(reusableTarget({ ref: "e3", role: "button", name: "提交", css: "#missing" })).toEqual({
    role: "button",
    name: "提交",
  });
  expect(reusableTarget({ ref: "e1" })).toBeUndefined();
  expect(reusableTarget({ testId: "result", css: "#result" })).toEqual({ testId: "result" });
  expect(reusableTarget({ css: "#submit" })).toEqual({ css: "#submit" });
  expect(reusableTarget({ visual: "button.png", css: "#submit" })).toEqual({ css: "#submit" });
  expect(reusableTarget({ visual: "button.png" })).toEqual({ visual: "button.png" });
});

test("定位时 ref 优先于同时传来的 role", () => {
  const page = fakePage();
  resolveLocator(page.page, { ref: "e3", role: "button", name: "提交", css: "#missing" });
  resolveLocator(page.page, { role: "button" });
  resolveLocator(page.page, { label: "姓名" });
  resolveLocator(page.page, { text: "提交" });
  resolveLocator(page.page, { testId: "result" });
  resolveLocator(page.page, { css: "#submit" });

  expect(page.calls).toEqual([
    "ref:e3",
    "role:button:",
    "label:姓名",
    "text:提交",
    "testId:result",
    "css:#submit",
  ]);
  expect(() => resolveLocator(page.page, {})).toThrow("定位信息为空");
});

function fakePage(): { page: Page; calls: string[] } {
  const calls: string[] = [];
  const page = {
    getByRef: (ref: string) => {
      calls.push(`ref:${ref}`);
      return {};
    },
    getByRole: (role: string, options?: { name?: string }) => {
      calls.push(`role:${role}:${options?.name ?? ""}`);
      return {};
    },
    getByLabel: (label: string) => {
      calls.push(`label:${label}`);
      return {};
    },
    getByText: (text: string) => {
      calls.push(`text:${text}`);
      return {};
    },
    getByTestId: (testId: string) => {
      calls.push(`testId:${testId}`);
      return {};
    },
    locator: (css: string) => {
      calls.push(`css:${css}`);
      return {};
    },
  };
  return { page: page as unknown as Page, calls };
}
