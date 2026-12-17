import { createServer } from "node:http";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { callBrowserTool, createBrowserSession, locatorTargetSchema, type BrowserSession } from "./index.ts";

const PAGE = `<!doctype html>
<html lang="zh-CN">
<body>
  <label for="name">姓名</label>
  <input id="name" />
  <label for="city">城市</label>
  <select id="city">
    <option value="">请选择</option>
    <option value="hz">杭州</option>
    <option value="sh">上海</option>
  </select>
  <label for="note">备注</label>
  <input id="note" />
  <label for="agree">同意</label>
  <input id="agree" type="checkbox" />
  <label for="file">附件</label>
  <input id="file" type="file" />
  <button type="button" id="choose">选择文件</button>
  <button type="button" id="submit">提交</button>
  <button type="button" id="ask">确认删除</button>
  <button type="button" id="popup">打开新页</button>
  <button type="button" id="dbl">双击此处</button>
  <p id="result" data-testid="result" hidden></p>
  <script>
    console.error("页面错误");
    const result = document.getElementById("result");
    function show(text) {
      result.hidden = false;
      result.textContent = text;
    }
    document.getElementById("submit").addEventListener("click", () => {
      const name = document.getElementById("name").value;
      show(name ? "已提交 " + name : "请填写姓名");
    });
    document.getElementById("note").addEventListener("keydown", (event) => {
      if (event.key === "Enter") show("回车 " + event.target.value);
    });
    document.getElementById("ask").addEventListener("click", () => {
      if (confirm("确定删除？")) show("已删除");
    });
    document.getElementById("popup").addEventListener("click", () => {
      window.open(location.href + "child");
    });
    document.getElementById("choose").addEventListener("click", () => {
      document.getElementById("file").click();
    });
    document.getElementById("dbl").addEventListener("dblclick", () => {
      show("双击了");
    });
  </script>
</body>
</html>`;

let pageUrl = "";
let artifactDir = "";
let session: BrowserSession;
let closeServer: () => Promise<void> = async () => {};

beforeAll(async () => {
  artifactDir = await mkdtemp(join(tmpdir(), "e2e-browser-"));
  const server = createServer((_req, res) => {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(PAGE);
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("测试服务没有端口");
  pageUrl = `http://127.0.0.1:${address.port}/`;
  closeServer = () =>
    new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  session = await createBrowserSession({ artifactDir, headless: true, timeoutMs: 4_000 });
}, 30_000);

afterAll(async () => {
  await session?.close();
  await closeServer();
  await rm(artifactDir, { recursive: true, force: true });
});

test("空定位和缺少 role 的 name 不能通过校验", () => {
  expect(locatorTargetSchema.safeParse({}).success).toBe(false);
  expect(locatorTargetSchema.safeParse({ name: "提交" }).success).toBe(false);
  expect(locatorTargetSchema.safeParse({ role: "button", name: "提交" }).success).toBe(true);
  expect(locatorTargetSchema.safeParse({ ref: "e3" }).success).toBe(true);
  expect(locatorTargetSchema.safeParse({ ref: "提交" }).success).toBe(false);
  expect(locatorTargetSchema.safeParse({ ref: "e3", name: "提交" }).success).toBe(true);
});

test("填写并提交后，文本断言成立", async () => {
  const opened = await session.tools.navigate(pageUrl);
  expect(opened.ok).toBe(true);
  expect(opened.passed).toBeUndefined();

  const hidden = await session.tools.assert({ type: "hidden", target: { testId: "result" } });
  expect(hidden).toMatchObject({ ok: true, passed: true });

  // role 和错误的 css 同时存在时用 role。这里用来钉住定位顺序。
  const filled = await session.tools.fill({ label: "姓名" }, "张三");
  const clicked = await session.tools.click({ role: "button", name: "提交", css: "#does-not-exist" });
  const visible = await session.tools.assert({ type: "text", expected: "已提交 张三" });

  expect(filled.ok).toBe(true);
  expect(clicked.ok).toBe(true);
  expect(clicked.passed).toBeUndefined();
  expect(visible).toMatchObject({ ok: true, passed: true });
});

test("断言不成立时，工具仍算执行完", async () => {
  await session.tools.navigate(pageUrl);
  const result = await session.tools.assert({ type: "text", expected: "并不存在的结果" });
  expect(result.ok).toBe(true);
  expect(result.passed).toBe(false);
  expect(result.error).toContain("并不存在的结果");
});

test("选择器找不到元素时，工具失败且没有断言结果", async () => {
  await session.tools.navigate(pageUrl);
  const result = await session.tools.click({ css: "#missing" });
  expect(result.ok).toBe(false);
  expect(result.passed).toBeUndefined();
  expect(result.error).toBe("操作超时");
});

test("参数不合法时直接失败，不去等页面", async () => {
  const result = await session.tools.click({});
  expect(result).toMatchObject({ ok: false, durationMs: 0 });
  expect(result.error).toContain("定位");
});

test("快照、截图和网络记录能对上这次打开的页面", async () => {
  await session.tools.navigate(pageUrl);
  const shot = await session.tools.snapshot();
  const image = await session.tools.screenshot();

  expect(shot.ok).toBe(true);
  expect(shot.data?.aria).toContain("提交");
  expect(shot.data?.aria).toContain("[ref=");
  expect(shot.data?.url).toBe(pageUrl);
  expect(await readFile(shot.data?.path ?? "", "utf8")).toBe(shot.data?.aria);
  expect(image.ok).toBe(true);

  const bytes = await readFile(image.data?.path ?? "");
  expect(bytes.subarray(0, 4).toString("hex")).toBe("89504e47");
  expect(session.networkLog().some((entry) => entry.status === 200 && entry.url === pageUrl)).toBe(true);
});

test("可以选择选项并上传文件", async () => {
  await session.tools.navigate(pageUrl);
  const filePath = join(artifactDir, "note.txt");
  await writeFile(filePath, "hello");

  const selected = await session.tools.select({ label: "城市" }, "hz");
  const city = await session.tools.assert({ type: "value", target: { label: "城市" }, expected: "hz" });
  const uploaded = await session.tools.upload({ label: "附件" }, filePath);
  const fileValue = await session.tools.assert({
    type: "value",
    target: { label: "附件" },
    expected: "C:\\fakepath\\note.txt",
  });

  expect(selected.ok).toBe(true);
  expect(city).toMatchObject({ ok: true, passed: true });
  expect(uploaded.ok).toBe(true);
  expect(fileValue).toMatchObject({ ok: true, passed: true });
});

test("取消会停掉正在等待的操作，重复关闭不会报错", async () => {
  const controller = new AbortController();
  const cancellable = await createBrowserSession({
    artifactDir,
    headless: true,
    signal: controller.signal,
    timeoutMs: 4_000,
  });
  const pending = cancellable.tools.wait({ type: "timeout", ms: 30_000 });
  controller.abort();
  const result = await pending;
  expect(result).toMatchObject({ ok: false, error: "操作已取消" });
  await expect(cancellable.close()).resolves.toBeUndefined();
  await expect(cancellable.close()).resolves.toBeUndefined();
}, 20_000);

test("agent 用同一次快照里的 ref 填写并点击", async () => {
  await session.tools.navigate(pageUrl);
  const shot = await session.tools.snapshot();
  const aria = shot.data?.aria ?? "";
  const nameRef = refIn(aria, /textbox "姓名" \[ref=((?:f\d+)?e\d+)\]/);
  const buttonRef = refIn(aria, /button "提交" \[ref=((?:f\d+)?e\d+)\]/);

  const filled = await callBrowserTool(session, "fill", { target: { ref: nameRef }, value: "张三" });
  const clicked = await callBrowserTool(session, "click", { target: { ref: buttonRef } });
  const visible = await session.tools.assert({ type: "text", expected: "已提交 张三" });
  const located = await session.tools.locate({ ref: buttonRef });

  expect(filled.ok).toBe(true);
  expect(clicked.ok).toBe(true);
  expect(clicked.resolved).toEqual({ role: "button", name: "提交" });
  expect(visible).toMatchObject({ ok: true, passed: true });
  expect(located).toMatchObject({ ok: true, resolved: { role: "button", name: "提交" } });

  await session.tools.navigate(pageUrl);
  const stale = await session.tools.click({ ref: buttonRef });
  expect(stale).toMatchObject({ ok: false, durationMs: 0 });
  expect(stale.error).toContain("ref");
});

test("勾选、回车、逐键输入和双击", async () => {
  await session.tools.navigate(pageUrl);
  const checked = await session.tools.check({ label: "同意" });
  const on = await session.tools.assert({ type: "checked", target: { label: "同意" }, expected: true });
  const cleared = await session.tools.uncheck({ label: "同意" });
  const off = await session.tools.assert({ type: "checked", target: { label: "同意" }, expected: false });

  await session.tools.fill({ label: "备注" }, "你好");
  const pressed = await session.tools.press("Enter", { label: "备注" });
  const entered = await session.tools.assert({ type: "text", expected: "回车 你好" });

  await session.tools.navigate(pageUrl);
  const typed = await session.tools.type({ label: "备注" }, "甲");
  const read = await session.tools.read({ label: "备注" });
  const doubled = await session.tools.click({ role: "button", name: "双击此处" }, { clickCount: 2 });
  const doubleText = await session.tools.assert({ type: "text", expected: "双击了" });

  expect(checked.ok).toBe(true);
  expect(on).toMatchObject({ ok: true, passed: true });
  expect(cleared.ok).toBe(true);
  expect(off).toMatchObject({ ok: true, passed: true });
  expect(pressed.ok).toBe(true);
  expect(entered).toMatchObject({ ok: true, passed: true });
  expect(typed.ok).toBe(true);
  expect(read.data).toMatchObject({ value: "甲" });
  expect(doubled.ok).toBe(true);
  expect(doubleText).toMatchObject({ ok: true, passed: true });
});

test("后退、前进、刷新、悬停和滚动", async () => {
  await session.tools.navigate(pageUrl);
  await session.tools.navigate(`${pageUrl}next`);
  const back = await session.tools.goBack();
  const forward = await session.tools.goForward();
  const reloaded = await session.tools.reload();
  const hovered = await session.tools.hover({ role: "button", name: "提交" });
  const scrolled = await session.tools.scroll({ type: "wheel", direction: "down" });

  expect(back).toMatchObject({ ok: true, data: { url: pageUrl } });
  expect(forward.data?.url).toBe(`${pageUrl}next`);
  expect(reloaded.data?.status).toBe(200);
  expect(hovered.ok).toBe(true);
  expect(scrolled.ok).toBe(true);
});

test("先登记弹窗再点击，文案记在控制台", async () => {
  await session.tools.navigate(pageUrl);
  const armed = await session.tools.dialog({ action: "accept" });
  const clicked = await session.tools.click({ role: "button", name: "确认删除" });
  const text = await session.tools.assert({ type: "text", expected: "已删除" });
  const logs = await session.tools.console();

  expect(armed).toMatchObject({ ok: true, data: { armed: true } });
  expect(clicked.ok).toBe(true);
  expect(text).toMatchObject({ ok: true, passed: true });
  expect(logs.data?.some((entry) => entry.type === "dialog" && entry.text.includes("确定删除"))).toBe(true);
  expect(logs.data?.some((entry) => entry.text.includes("页面错误"))).toBe(true);
});

test("登记文件后再点上传按钮", async () => {
  await session.tools.navigate(pageUrl);
  const filePath = join(artifactDir, "picked.txt");
  await writeFile(filePath, "picked");
  const missing = await session.tools.expectFile(join(artifactDir, "missing.txt"));
  const armed = await session.tools.expectFile(filePath);
  const clicked = await session.tools.click({ role: "button", name: "选择文件" });
  const fileValue = await session.tools.assert({
    type: "value",
    target: { label: "附件" },
    expected: "C:\\fakepath\\picked.txt",
  });

  expect(missing.ok).toBe(false);
  expect(missing.error).toContain("不存在");
  expect(armed.ok).toBe(true);
  expect(clicked.ok).toBe(true);
  expect(fileValue).toMatchObject({ ok: true, passed: true });
});

test("可以切换新标签页，但不能关掉最后一个", async () => {
  await session.tools.navigate(pageUrl);
  const opened = await session.tools.click({ role: "button", name: "打开新页" });
  expect(opened.ok).toBe(true);
  await expect
    .poll(async () => {
      const listed = await session.tools.tabs({ action: "list" });
      return listed.data?.some((page) => page.url.includes("child")) ?? false;
    })
    .toBe(true);

  const listed = await session.tools.tabs({ action: "list" });
  const child = listed.data?.find((page) => page.url.includes("child"));
  const selected = await session.tools.tabs({ action: "select", index: child?.index ?? -1 });
  expect(selected.data?.find((page) => page.active)?.url).toContain("child");

  const closed = await session.tools.tabs({ action: "close", index: child?.index });
  expect(closed.ok).toBe(true);
  expect(closed.data?.some((page) => page.url.includes("child"))).toBe(false);

  const last = await session.tools.tabs({ action: "close", index: 0 });
  expect(last.ok).toBe(false);
  expect(last.error).toContain("至少保留一个标签页");
});

function refIn(aria: string, pattern: RegExp): string {
  const ref = pattern.exec(aria)?.[1];
  if (!ref) throw new Error(`快照里没有匹配 ${pattern}`);
  return ref;
}
