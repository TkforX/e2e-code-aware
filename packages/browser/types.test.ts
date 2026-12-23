import { expect, test } from "vitest";
import {
  assertionSchema,
  dialogActionSchema,
  locatorTargetSchema,
  scrollActionSchema,
  selectValueSchema,
  tabsActionSchema,
  waitConditionSchema,
} from "./types.ts";

test("定位、选项和等待的边界", () => {
  expect(locatorTargetSchema.safeParse({ ref: "f1e3" }).success).toBe(true);
  expect(locatorTargetSchema.safeParse({ ref: "e" }).success).toBe(false);
  expect(locatorTargetSchema.safeParse({ name: "提交" }).success).toBe(false);
  expect(locatorTargetSchema.safeParse({ visual: "button.png" }).success).toBe(true);

  expect(selectValueSchema.safeParse("hz").success).toBe(true);
  expect(selectValueSchema.safeParse(["hz", "sh"]).success).toBe(true);
  expect(selectValueSchema.safeParse([]).success).toBe(false);
  expect(selectValueSchema.safeParse("").success).toBe(false);

  expect(waitConditionSchema.safeParse({ type: "timeout", ms: 60_000 }).success).toBe(true);
  expect(waitConditionSchema.safeParse({ type: "timeout", ms: 60_001 }).success).toBe(false);
  expect(waitConditionSchema.safeParse({ type: "timeout", ms: 0 }).success).toBe(false);
  expect(waitConditionSchema.safeParse({ type: "url", expected: "/orders" }).success).toBe(true);
});

test("断言、滚动、弹窗和标签页的形状", () => {
  expect(assertionSchema.safeParse({ type: "url", expected: "/orders" }).success).toBe(true);
  expect(assertionSchema.safeParse({ type: "url", expected: "" }).success).toBe(false);
  expect(assertionSchema.safeParse({ type: "checked", expected: true, target: { label: "同意" } }).success).toBe(true);
  expect(assertionSchema.safeParse({ type: "api", url: "/orders", status: 200 }).success).toBe(true);
  expect(assertionSchema.safeParse({ type: "database", sql: "select 1", expected: "1" }).success).toBe(true);
  expect(assertionSchema.safeParse({ type: "dom", expected: "订单已创建" }).success).toBe(true);
  expect(assertionSchema.safeParse({ type: "visual", expected: "home.png" }).success).toBe(true);
  expect(assertionSchema.safeParse({ type: "model", expected: "已经进入首页" }).success).toBe(true);
  expect(assertionSchema.safeParse({ type: "value", expected: "", target: {} }).success).toBe(false);

  expect(scrollActionSchema.safeParse({ type: "wheel", direction: "up" }).success).toBe(true);
  expect(scrollActionSchema.safeParse({ type: "wheel", direction: "up", amount: 0 }).success).toBe(false);
  expect(scrollActionSchema.safeParse({ type: "intoView", target: { css: "#end" } }).success).toBe(true);

  expect(dialogActionSchema.safeParse({ action: "accept", promptText: "好" }).success).toBe(true);
  expect(dialogActionSchema.safeParse({ action: "ignore" }).success).toBe(false);

  expect(tabsActionSchema.safeParse({ action: "list" }).success).toBe(true);
  expect(tabsActionSchema.safeParse({ action: "select", index: -1 }).success).toBe(false);
  expect(tabsActionSchema.safeParse({ action: "new", url: "" }).success).toBe(false);
});
