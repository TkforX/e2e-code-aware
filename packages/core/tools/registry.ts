import type { z } from "zod";

export interface ToolRunContext {
  signal: AbortSignal;
}

export interface ToolDefinition {
  name: string;
  description: string;
  input: z.ZodType;
  execute(input: unknown, ctx: ToolRunContext): Promise<unknown>;
}

export interface ToolSchema {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export function defineTool<T>(tool: {
  name: string;
  description: string;
  input: z.ZodType<T>;
  execute(input: T, ctx: ToolRunContext): Promise<unknown>;
}): ToolDefinition {
  return {
    name: tool.name,
    description: tool.description,
    input: tool.input,
    execute: (input, ctx) => tool.execute(input as T, ctx),
  };
}

export class ToolRegistry {
  private readonly tools: ToolDefinition[] = [];

  register(tool: ToolDefinition): void {
    if (tool.name.trim().length === 0) throw new Error("工具名称不能为空");
    if (tool.description.trim().length === 0) throw new Error("工具说明不能为空");
    if (this.tools.some((item) => item.name === tool.name)) {
      throw new Error(`已有同名工具：${tool.name}`);
    }
    this.tools.push(tool);
  }

  get(name: string): ToolDefinition | undefined {
    return this.tools.find((item) => item.name === name);
  }

  list(): readonly ToolDefinition[] {
    return this.tools;
  }

  schemas(): ToolSchema[] {
    return this.tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      parameters: tool.input.toJSONSchema() as Record<string, unknown>,
    }));
  }
}
