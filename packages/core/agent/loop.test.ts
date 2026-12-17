import { expect, test } from "vitest";
import { z } from "zod";
import { defineTool, ToolRegistry } from "../tools/registry.ts";
import type { AgentEvent } from "./event.ts";
import { AgentLoop, type AgentModel, type AssistantTurn } from "./loop.ts";

test("先调用工具，再根据结果结束", async () => {
  const events: AgentEvent[] = [];
  let seen = "";
  const registry = new ToolRegistry();
  registry.register(
    defineTool({
      name: "echo",
      description: "回声",
      input: z.object({ text: z.string() }),
      execute: async (input) => {
        seen = input.text;
        return input.text;
      },
    }),
  );
  const loop = new AgentLoop({
    registry,
    system: "只使用工具",
    model: scripted([
      { content: "先看一下", toolCalls: [{ id: "c1", name: "echo", input: { text: "你好" } }] },
      { content: "结束" },
    ]),
    onEvent: (event) => events.push(event),
  });

  const result = await loop.run("开始");
  expect(seen).toBe("你好");
  expect(result.state).toBe("completed");
  expect(result.messages.map((message) => message.role)).toEqual(["system", "user", "assistant", "tool", "assistant"]);
  expect(result.messages.at(-1)).toMatchObject({ role: "assistant", content: "结束" });
  expect(events.at(-1)).toEqual({ type: "done", state: "completed" });
  expect(events.some((event) => event.type === "tool_result" && event.result.ok)).toBe(true);
});

test("工具失败后把结果交回模型，不自动再调一次", async () => {
  let calls = 0;
  const registry = new ToolRegistry();
  registry.register(
    defineTool({
      name: "echo",
      description: "回声",
      input: z.object({ text: z.string() }),
      execute: async () => {
        calls += 1;
        throw new Error("页面没有打开");
      },
    }),
  );
  const result = await new AgentLoop({
    registry,
    model: scripted([
      { toolCalls: [{ id: "c1", name: "echo", input: { text: "你好" } }] },
      { content: "知道了" },
    ]),
  }).run("开始");

  expect(calls).toBe(1);
  expect(result.state).toBe("completed");
  expect(result.messages.find((message) => message.role === "tool")).toMatchObject({ ok: false });
});

test("步数用完时停止，取消时不再问模型", async () => {
  const registry = new ToolRegistry();
  registry.register(
    defineTool({
      name: "echo",
      description: "回声",
      input: z.object({ text: z.string() }),
      execute: async (input) => input.text,
    }),
  );
  const limited = await new AgentLoop({
    registry,
    maxSteps: 1,
    model: scripted([{ toolCalls: [{ id: "c1", name: "echo", input: { text: "你好" } }] }]),
  }).run("开始");
  expect(limited.state).toBe("failed");
  expect(limited.error).toBe("已达到最大步数");
  expect(limited.messages.some((message) => message.role === "tool")).toBe(false);

  let asked = 0;
  const controller = new AbortController();
  const cancelled = await new AgentLoop({
    registry,
    signal: controller.signal,
    model: {
      async next() {
        asked += 1;
        controller.abort();
        throw new Error("Timeout");
      },
    },
  }).run("开始");
  expect(asked).toBe(1);
  expect(cancelled.state).toBe("cancelled");
  expect(cancelled.error).toBeUndefined();
});

test("模型返回的 toolCalls 不是数组时失败", async () => {
  const result = await new AgentLoop({
    registry: new ToolRegistry(),
    model: {
      async next() {
        return { toolCalls: "click" } as unknown as AssistantTurn;
      },
    },
  }).run("开始");
  expect(result).toMatchObject({ state: "failed", error: "模型返回的 toolCalls 不是数组" });
});

test("同一次循环不能跑第二遍", async () => {
  const loop = new AgentLoop({
    registry: new ToolRegistry(),
    model: scripted([{ content: "好" }]),
  });
  await loop.run("开始");
  await expect(loop.run("再来")).rejects.toThrow("这次循环已经开始");
});

function scripted(turns: AssistantTurn[]): AgentModel {
  let index = 0;
  return {
    async next() {
      const turn = turns[index];
      index += 1;
      return turn ?? { content: "" };
    },
  };
}
