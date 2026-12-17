import { expect, test } from "vitest";
import { z } from "zod";
import { defineTool, ToolRegistry } from "./registry.ts";

test("按注册顺序给出模型用的名称、说明和参数", () => {
  const registry = new ToolRegistry();
  registry.register(echo("echo"));
  registry.register(echo("read"));
  const schemas = registry.schemas();
  expect(schemas.map((item) => item.name)).toEqual(["echo", "read"]);
  expect(schemas[0]?.description).toBe("回声");
  expect(JSON.stringify(schemas[0]?.parameters)).toContain("text");
});

test("空名称、空说明和重名不能注册", () => {
  const registry = new ToolRegistry();
  expect(() => registry.register(echo("  "))).toThrow("工具名称不能为空");
  expect(() => registry.register({ ...echo("echo"), description: " " })).toThrow("工具说明不能为空");
  registry.register(echo("echo"));
  expect(() => registry.register(echo("echo"))).toThrow("已有同名工具：echo");
});

function echo(name: string) {
  return defineTool({
    name,
    description: "回声",
    input: z.object({ text: z.string().min(1) }),
    execute: async (input) => input.text,
  });
}
