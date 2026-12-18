import type { z } from "zod";

export interface ToolRunContext {
  signal?: AbortSignal;
}

export interface Tool<T = unknown> {
  name: string;
  description: string;
  schema: z.ZodType<T>;
  execute(input: T, ctx: ToolRunContext): Promise<unknown>;
}

export function defineTool<T>(tool: Tool<T>): Tool<T> {
  return tool;
}
