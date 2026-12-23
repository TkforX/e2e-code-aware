import { expect, test } from "vitest";
import { sliceMarkdown } from "./slice.ts";

const manual = `# 登录

打开登录页，输入账号和密码。

密码错误时留在登录页。

## 创建订单

登录后填写客户和金额，提交订单。
`;

test("按标题和段落切开，并记下原文位置", () => {
  const slices = sliceMarkdown("manual", manual);
  expect(slices.map((slice) => slice.heading)).toEqual(["登录", "登录", "登录 / 创建订单"]);
  expect(slices[0]?.text).toBe("打开登录页，输入账号和密码。");
  expect(manual.slice(slices[0]?.start, slices[0]?.end)).toBe("打开登录页，输入账号和密码。");
  expect(slices[2]?.text).toContain("提交订单");
});

test("改一个字后切片文本跟着变", () => {
  const changed = manual.replace("提交订单", "提交订单。");
  const before = sliceMarkdown("manual", manual);
  const after = sliceMarkdown("manual", changed);
  expect(after[2]?.text).not.toBe(before[2]?.text);
});
