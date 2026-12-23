import { expect, test } from "vitest";
import { modelBaseUrl } from "./modelUrl.ts";

test("去掉尾斜杠和 chat/completions 后缀", () => {
  expect(modelBaseUrl("https://api.openai.com/v1")).toBe("https://api.openai.com/v1");
  expect(modelBaseUrl("https://api.openai.com/v1/")).toBe("https://api.openai.com/v1");
  expect(modelBaseUrl("https://api.openai.com/v1///")).toBe("https://api.openai.com/v1");
  expect(modelBaseUrl("https://api.openai.com/v1/chat/completions")).toBe("https://api.openai.com/v1");
  expect(modelBaseUrl("https://api.openai.com/v1/chat/completions/")).toBe("https://api.openai.com/v1");
  expect(modelBaseUrl("https://api.openai.com/v1/CHAT/COMPLETIONS")).toBe("https://api.openai.com/v1");
});
