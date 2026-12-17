import { expect, test } from "vitest";
import type { Page } from "playwright";
import type { ToolContext } from "./context.ts";
import { actionError, AMBIGUOUS_TARGET_ERROR, parse, runAction, runNavigation, waitForMs } from "./execute.ts";
import { z } from "zod";

test("取消和已关闭时不执行操作", async () => {
  const aborted = context({ signal: AbortSignal.abort() });
  let ran = false;
  const cancelled = await runAction(aborted, async () => {
    ran = true;
  });
  expect(ran).toBe(false);
  expect(cancelled).toMatchObject({ ok: false, error: "操作已取消", durationMs: 0 });

  const closed = context({ isClosed: () => true });
  const stopped = await runAction(closed, async () => {
    ran = true;
  });
  expect(ran).toBe(false);
  expect(stopped).toMatchObject({ ok: false, error: "浏览器已关闭", durationMs: 0 });
});

test("地址没变时保留快照，地址变了就丢掉", async () => {
  const same = harness("http://a/page");
  const stayed = await runAction(same.ctx, async () => ({ n: 1 }), { role: "button", name: "提交" });
  expect(stayed).toMatchObject({
    ok: true,
    data: { n: 1 },
    resolved: { role: "button", name: "提交" },
  });
  expect(stayed.passed).toBeUndefined();
  expect(same.forgotten).toBe(0);

  const moved = harness("http://a/page");
  const left = await runAction(moved.ctx, async () => {
    moved.url = "http://a/next";
  });
  expect(left.ok).toBe(true);
  expect(left.data).toBeUndefined();
  expect(moved.forgotten).toBe(1);
});

test("显式导航即使地址没变也会丢掉快照，失败且地址未变则保留", async () => {
  const reloaded = harness("http://a/page");
  const done = await runNavigation(reloaded.ctx, async () => ({ url: reloaded.url, status: 200 }));
  expect(done.ok).toBe(true);
  expect(reloaded.forgotten).toBe(1);

  const stuck = harness("http://a/page");
  const failed = await runNavigation(stuck.ctx, async () => {
    throw new Error("没有可以返回的页面");
  });
  expect(failed).toMatchObject({ ok: false, error: "没有可以返回的页面" });
  expect(stuck.forgotten).toBe(0);
});

test("操作中途页面对象不可读时，仍然丢掉快照", async () => {
  let reads = 0;
  const state = harness("http://a/page");
  state.ctx.getPage = () => {
    reads += 1;
    if (reads > 1) throw new Error("页面没了");
    return page(state);
  };
  const result = await runAction(state.ctx, async () => "ok");
  expect(result).toMatchObject({ ok: true, data: "ok" });
  expect(state.forgotten).toBe(1);
});

test("把 Playwright 错误收成固定文案，取消优先于超时", async () => {
  const ctx = context();
  expect(actionError(ctx, new Error("locator.click: Timeout 1000ms exceeded"))).toBe("操作超时");
  expect(actionError(ctx, new Error("Timeout 1000ms exceeded\nwaiting for locator('aria-ref=e2')"))).toBe(
    "这个 ref 已经失效，请重新快照",
  );
  expect(actionError(ctx, new Error("strict mode violation"))).toBe(AMBIGUOUS_TARGET_ERROR);
  expect(actionError(ctx, new Error("Target page, context or browser has been closed"))).toBe("浏览器已关闭");
  expect(actionError(ctx, "页面没有打开")).toBe("页面没有打开");
  expect(actionError(ctx, new Error("   \n"))).toBe("浏览器操作失败");

  const controller = new AbortController();
  const live = context({ signal: controller.signal });
  const result = await runAction(live, async () => {
    controller.abort();
    throw new Error("Timeout 1000ms exceeded");
  });
  expect(result.error).toBe("操作已取消");
});

test("参数错误取第一条有内容的说明", () => {
  const parsed = parse(z.string().min(1, "地址不能为空"), "");
  expect(parsed.ok).toBe(false);
  if (parsed.ok) return;
  expect(parsed.result).toMatchObject({ ok: false, error: "地址不能为空", durationMs: 0 });
});

test("等待可以被取消", async () => {
  const controller = new AbortController();
  const pending = waitForMs(5_000, controller.signal);
  controller.abort();
  await expect(pending).rejects.toThrow("操作已取消");
  await expect(waitForMs(1, AbortSignal.abort())).rejects.toThrow("操作已取消");
});

function harness(initial: string): { ctx: ToolContext; forgotten: number; url: string } {
  const state = { forgotten: 0, url: initial, ctx: undefined as unknown as ToolContext };
  state.ctx = context({
    getPage: () => page(state),
    forgetSnapshot: () => {
      state.forgotten += 1;
    },
  });
  return state;
}

function page(state: { url: string }): Page {
  return { url: () => state.url } as unknown as Page;
}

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
