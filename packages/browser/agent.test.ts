import { expect, test } from "vitest";
import { browserToolNames, callBrowserTool, listBrowserTools, type BrowserSession } from "./index.ts";

test("工具清单给模型的是名称、说明和参数，没有任意脚本", () => {
  const tools = listBrowserTools();
  expect(tools.map((tool) => tool.name)).toEqual([...browserToolNames]);
  expect(browserToolNames).not.toContain("evaluate");
  const snapshot = tools.find((tool) => tool.name === "snapshot");
  expect(snapshot?.description).toContain("ref");
  expect(JSON.stringify(snapshot?.parameters)).toContain("object");
  const click = tools.find((tool) => tool.name === "click");
  expect(JSON.stringify(click?.parameters)).toContain("ref");
});

test("未知工具和空地址在调用浏览器之前失败", async () => {
  const session = undefined as unknown as BrowserSession;
  const missing = await callBrowserTool(session, "evaluate", { expression: "1" });
  const unnamed = await callBrowserTool(session, 1 as unknown as string, {});
  const empty = await callBrowserTool(session, "navigate", { url: "" });
  const click = await callBrowserTool(session, "click", { target: { role: "button" }, extra: true });
  const wait = await callBrowserTool(session, "wait", { type: "timeout", ms: 60_001 });
  const tab = await callBrowserTool(session, "tabs", { action: "select", index: -1 });

  expect(missing).toMatchObject({ ok: false, durationMs: 0 });
  expect(missing.error).toContain("没有这个工具");
  expect(unnamed).toMatchObject({ ok: false, error: "没有这个工具", durationMs: 0 });
  expect(empty.error).toContain("地址");
  expect(click.ok).toBe(false);
  expect(wait.ok).toBe(false);
  expect(tab.ok).toBe(false);
});

test("每个工具都有说明，名称不重复", () => {
  const tools = listBrowserTools();
  expect(new Set(tools.map((tool) => tool.name)).size).toBe(tools.length);
  expect(tools.every((tool) => tool.description.length > 0)).toBe(true);
});
