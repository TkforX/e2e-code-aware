import { SystemMessage } from "@langchain/core/messages";
import type { GraphNode } from "@langchain/langgraph";
import { ContextBuilder } from "../context/ContextBuilder.ts";
import { AgentState } from "../state/AgentState.ts";
import { toLangChainTool } from "../tools/ToolAdapter.ts";
import { ensureRunning, type NodeConfig } from "./nodeConfig.ts";

/** 长期记忆和外部知识只放进这次模型调用，不写回图状态。 */
export const thinkNode: GraphNode<typeof AgentState> = async (state, config) => {
  const ctx = ensureRunning(config as NodeConfig);
  const runtime = config as NodeConfig;
  const extra = await ContextBuilder.create(runtime.store, ctx.knowledge).build({
    projectId: ctx.projectId,
    goal: state.goal,
  });
  const system = ["你是测试助手。需要人确认时，在回复里写「需要审核」。", extra]
    .filter((part) => part.length > 0)
    .join("\n\n");
  const model = ctx.model.bindTools(ctx.tools.list().map((item) => toLangChainTool(item)));
  const response = await model.invoke([new SystemMessage(system), ...state.messages]);
  return { messages: [response], step: 1 };
};
