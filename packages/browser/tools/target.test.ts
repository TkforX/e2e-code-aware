import { expect, test } from "vitest";
import type { Page } from "playwright";
import type { ToolContext } from "../runtime/context.ts";
import { withTarget } from "./target.ts";

test("失效的 ref 直接失败，不会去点页面", async () => {
  let looked = false;
  const ctx = context({
    lookupRef: () => undefined,
    getPage: () => {
      looked = true;
      return {} as Page;
    },
  });
  const result = await withTarget(ctx, { ref: "e9" }, async () => "clicked");
  expect(looked).toBe(false);
  expect(result).toMatchObject({ ok: false, durationMs: 0, error: "这个 ref 不在最近一次快照里，请重新快照" });
});

test("快照里有 ref 时，用它点元素，并带回可写回的定位", async () => {
  const seen: string[] = [];
  const ctx = context({
    lookupRef: (ref) => (ref === "e3" ? { target: { role: "button", name: "提交" } } : undefined),
    getPage: () =>
      ({
        url: () => "http://page",
        getByRef: (ref: string) => {
          seen.push(ref);
          return { id: ref };
        },
      }) as unknown as Page,
  });
  const result = await withTarget(ctx, { ref: "e3", css: "#missing" }, async (locator) => locator);
  expect(seen).toEqual(["e3"]);
  expect(result).toMatchObject({
    ok: true,
    resolved: { role: "button", name: "提交" },
  });
});

test("定位字段为空时失败，并且不读页面", async () => {
  let looked = false;
  const ctx = context({
    getPage: () => {
      looked = true;
      return {} as Page;
    },
  });
  const result = await withTarget(ctx, {}, async () => undefined);
  expect(looked).toBe(false);
  expect(result.ok).toBe(false);
  expect(result.error).toContain("定位");
});

function context(overrides: Partial<ToolContext> = {}): ToolContext {
  return {
    getPage: () => ({ url: () => "about:blank" }) as unknown as Page,
    signal: new AbortController().signal,
    timeoutMs: 1_000,
    isClosed: () => false,
    nextScreenshotPath: () => "",
    nextSnapshotPath: () => "",
    replaceRefs: () => {},
    lookupRef: () => undefined,
    forgetSnapshot: () => {},
    listPages: async () => [],
    selectPage: async () => {},
    closePage: async () => {},
    openPage: async () => {},
    armDialog: () => {},
    armFileChooser: () => {},
    takeArmedFile: () => undefined,
    consoleLog: () => [],
    networkLog: () => [],
    ...overrides,
  };
}
