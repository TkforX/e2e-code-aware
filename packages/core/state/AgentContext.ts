import type { BaseMessage } from "@langchain/core/messages";
import type { AIMessage } from "@langchain/core/messages";
import { z } from "zod";
import type { ExternalKnowledge } from "../context/ContextRetriever.ts";
import type { ToolRegistry } from "../tools/ToolRegistry.ts";

export interface AgentChatModel {
  bindTools(tools: ReadonlyArray<{ name: string }>): AgentChatModel;
  invoke(messages: BaseMessage[]): Promise<AIMessage>;
}

/** 不进检查点的依赖。账号和密码不要放进来。 */
export interface AgentRuntimeContext {
  projectId: string;
  maxSteps: number;
  model: AgentChatModel;
  tools: ToolRegistry;
  knowledge: ExternalKnowledge;
}

export const AgentContextSchema = z.object({
  projectId: z.string(),
  maxSteps: z.number().int().positive(),
  model: z.custom<AgentChatModel>((value) => value != null),
  tools: z.custom<ToolRegistry>((value) => value != null),
  knowledge: z.custom<ExternalKnowledge>((value) => value != null),
});

export function readContext(config: { context?: AgentRuntimeContext }): AgentRuntimeContext {
  if (!config.context?.model || !config.context.tools || !config.context.knowledge) {
    throw new Error("缺少运行时上下文");
  }
  return config.context;
}

export function messageText(message: BaseMessage | { content?: unknown; text?: string }): string {
  if (typeof message.text === "string" && message.text.length > 0) return message.text;
  const content = message.content;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => {
      if (typeof part === "string") return part;
      if (part && typeof part === "object" && "text" in part) return String(part.text);
      return "";
    })
    .join("");
}
