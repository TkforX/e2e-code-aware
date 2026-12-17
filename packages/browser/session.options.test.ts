import { expect, test } from "vitest";
import { createBrowserSession } from "./session.ts";

test("会话参数不合法或已经取消时，不会启动浏览器", async () => {
  await expect(createBrowserSession({ artifactDir: "" })).rejects.toThrow("artifactDir 不能为空");
  await expect(createBrowserSession({ artifactDir: "artifacts", timeoutMs: 0 })).rejects.toThrow();
  await expect(createBrowserSession({ artifactDir: "artifacts", baseURL: "" })).rejects.toThrow();

  const controller = new AbortController();
  controller.abort();
  await expect(
    createBrowserSession({ artifactDir: "artifacts", signal: controller.signal }),
  ).rejects.toThrow("操作已取消");
});
