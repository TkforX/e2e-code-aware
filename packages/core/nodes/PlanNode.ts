import { SystemMessage } from "@langchain/core/messages";
import type { GraphNode } from "@langchain/langgraph";
import { messageText } from "../state/AgentContext.ts";
import { AgentState } from "../state/AgentState.ts";
import { ensureRunning, type NodeConfig } from "./nodeConfig.ts";

/** 先把目标收成步骤，模型没按行返回时也留下目标本身，检查点里看得到计划。 */
export const planNode: GraphNode<typeof AgentState> = async (state, config) => {
  if (state.plan.length > 0) return {};
  const ctx = ensureRunning(config as NodeConfig);
  const response = await ctx.model.bindTools([]).invoke([
    new SystemMessage("只输出计划，每行一个步骤。"),
    ...state.messages,
  ]);
  const lines = messageText(response)
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  return { plan: lines.length > 0 ? lines : [state.goal], step: 1 };
};
