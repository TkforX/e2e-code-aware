import { expect, test } from "vitest";
import { Memory } from "./memory.ts";
import type { AgentMessage } from "./message.ts";

test("超长时丢掉最早的对话，系统提示留下", () => {
  const memory = new Memory(3);
  memory.append(message("system", "规则"));
  memory.append(message("user", "第一句"));
  memory.append(message("assistant", "第二句"));
  memory.append(message("user", "第三句"));

  expect(memory.messages().map((item) => item.content)).toEqual(["规则", "第二句", "第三句"]);
  memory.messages().push(message("user", "外部改动"));
  expect(memory.messages()).toHaveLength(3);
});

test("maxMessages 不是正整数时不能创建", () => {
  expect(() => new Memory(0)).toThrow("maxMessages 必须是正整数");
});

function message(role: "system" | "user" | "assistant", content: string): AgentMessage {
  return { id: content, role, content };
}
