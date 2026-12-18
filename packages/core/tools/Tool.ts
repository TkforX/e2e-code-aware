import type { z } from "zod";

export interface ToolRunContext {
  signal?: AbortSignal;
}

/** 业务自己的工具。模型看到的是 ToolAdapter 转出来的 LangChain 工具。 */
export interface Tool<T = unknown> {
  name: string;
  description: string;
  schema: z.ZodType<T>;
  execute(input: T, ctx: ToolRunContext): Promise<unknown>;
}

export function defineTool<T>(tool: Tool<T>): Tool<T> {
  return tool;
}
