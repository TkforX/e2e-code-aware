import { expect, test } from "vitest";
import { z } from "zod";
import { defineTool, ToolRegistry } from "./ToolRegistry.ts";

test("按注册顺序保存工具，空名称和重名不能登记", () => {
  const registry = new ToolRegistry();
  registry.register(echo("echo"));
  registry.register(echo("read"));
  expect(registry.list().map((tool) => tool.name)).toEqual(["echo", "read"]);
  expect(() => registry.register(echo("  "))).toThrow("工具名称不能为空");
  expect(() => registry.register({ ...echo("next"), description: " " })).toThrow("工具说明不能为空");
  expect(() => registry.register(echo("echo"))).toThrow("已有同名工具：echo");
});

function echo(name: string) {
  return defineTool({
    name,
    description: "回声",
    schema: z.object({ text: z.string() }),
    execute: async (input) => input.text,
  });
}
