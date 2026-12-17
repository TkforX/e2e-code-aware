import { expect, test } from "vitest";
import { AgentContext } from "./context.ts";
import { Memory } from "./memory.ts";
import { ToolRegistry } from "../tools/registry.ts";

test("状态只能沿调度顺序走", () => {
  const context = new AgentContext({
    memory: new Memory(),
    registry: new ToolRegistry(),
    signal: new AbortController().signal,
    maxSteps: 4,
  });

  context.transition("running");
  context.transition("waiting_model");
  context.transition("waiting_tool");
  context.transition("running");
  context.transition("waiting_model");
  context.transition("completed");
  expect(context.state).toBe("completed");
  expect(() => context.transition("running")).toThrow("不能从 completed 进入 running");
});

test("maxSteps 不是正整数时不能创建上下文", () => {
  expect(
    () =>
      new AgentContext({
        memory: new Memory(),
        registry: new ToolRegistry(),
        signal: new AbortController().signal,
        maxSteps: 0,
      }),
  ).toThrow("maxSteps 必须是正整数");
});
