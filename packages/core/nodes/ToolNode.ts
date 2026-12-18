import { AIMessage, ToolMessage } from "@langchain/core/messages";
import type { GraphNode } from "@langchain/langgraph";
import { AgentState } from "../state/AgentState.ts";
import { toLangChainTool } from "../tools/ToolAdapter.ts";
import { ensureRunning, type NodeConfig } from "./nodeConfig.ts";

/** 同一个模型回复里的工具按顺序执行。失败写成工具消息，不自动再跑。 */
export const toolNode: GraphNode<typeof AgentState> = async (state, config) => {
  const ctx = ensureRunning(config as NodeConfig);
  const last = state.messages.at(-1);
  if (!last || !AIMessage.isInstance(last) || (last.tool_calls?.length ?? 0) === 0) {
    return { messages: [] };
  }
  const byName = new Map(ctx.tools.list().map((item) => [item.name, toLangChainTool(item)]));
  const messages: ToolMessage[] = [];
  for (const call of last.tool_calls ?? []) {
    const found = byName.get(call.name);
    const toolCallId = call.id ?? call.name;
    if (!found) {
      messages.push(new ToolMessage({ content: `没有这个工具：${call.name}`, tool_call_id: toolCallId, status: "error" }));
      continue;
    }
    try {
      const observation = await found.invoke(call);
      messages.push(observation);
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      messages.push(new ToolMessage({
        content: text || "工具执行失败",
        tool_call_id: toolCallId,
        name: call.name,
        status: "error",
      }));
    }
  }
  return { messages, step: 1 };
};
