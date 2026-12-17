import { expect, test } from "vitest";
import { indexSnapshotRefs } from "./refs.ts";

const ARIA = `- generic [active] [ref=e1]:
  - heading "标题 \\"引号\\"" [level=1] [ref=e2]
  - link "订单" [ref=e3] [cursor=pointer]:
    - /url: /orders
  - checkbox "同意" [checked] [ref=e4]
  - combobox "城市" [ref=e5]:
    - option "杭州" [selected]
  - list [ref=e6]:
    - listitem [ref=e7]: 甲
    - listitem [ref=e8]: 乙
  - button "停用" [disabled] [ref=e9]`;

test("从同一次快照文本抽出可复用定位", () => {
  const refs = indexSnapshotRefs(ARIA);
  expect(refs.get("e1")?.target).toBeUndefined();
  expect(refs.get("e2")?.target).toEqual({ role: "heading", name: '标题 "引号"' });
  expect(refs.get("e3")?.target).toEqual({ role: "link", name: "订单" });
  expect(refs.get("e4")?.target).toEqual({ role: "checkbox", name: "同意" });
  expect(refs.get("e5")?.target).toEqual({ role: "combobox", name: "城市" });
  expect(refs.get("e6")?.target).toEqual({ role: "list" });
  expect(refs.get("e7")?.target).toEqual({ role: "listitem", name: "甲" });
  expect(refs.get("e9")?.target).toEqual({ role: "button", name: "停用" });
  expect(refs.has("e1")).toBe(true);
});

test("iframe 里的 ref 能留下，没有 ref 的行和空快照会跳过", () => {
  const refs = indexSnapshotRefs(`- button "内框" [ref=f2e4]\r\n    - /url: /orders\n- text: 姓名\n`);
  expect(refs.size).toBe(1);
  expect(refs.get("f2e4")?.target).toEqual({ role: "button", name: "内框" });
  expect(indexSnapshotRefs("").size).toBe(0);
  expect(indexSnapshotRefs("- link \"订单\" [ref=e3] [cursor=pointer]:\n").get("e3")?.target).toEqual({
    role: "link",
    name: "订单",
  });
});
