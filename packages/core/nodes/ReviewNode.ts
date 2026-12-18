import { HumanMessage } from "@langchain/core/messages";
import { interrupt, type GraphNode } from "@langchain/langgraph";
import { z } from "zod";
import { LongTermMemory } from "../memory/LongTermMemory.ts";
import { MemoryManager } from "../memory/MemoryManager.ts";
import { messageText } from "../state/AgentContext.ts";
import { AgentState } from "../state/AgentState.ts";
import { ensureRunning, type NodeConfig } from "./nodeConfig.ts";

export const reviewDecisionSchema = z.object({
  approved: z.boolean(),
  note: z.string().optional(),
});

export type ReviewDecision = z.infer<typeof reviewDecisionSchema>;

/**
 * 节点恢复时会从头再执行，所以写入长期记忆必须放在 interrupt 返回之后。
 */
export const reviewNode: GraphNode<typeof AgentState> = async (state, config) => {
  const ctx = ensureRunning(config as NodeConfig);
  const last = state.messages.at(-1);
  const pendingReview = last ? messageText(last) : state.goal;
  const decision = interrupt({ pendingReview }, { responseSchema: reviewDecisionSchema });
  if (decision.approved && decision.note) {
    const manager = new MemoryManager(new LongTermMemory((config as NodeConfig).store));
    await manager.confirm({ projectId: ctx.projectId, text: decision.note });
  }
  return {
    messages: [new HumanMessage(decision.approved ? "审核结果：通过" : "审核结果：拒绝")],
    pendingReview: "",
    step: 1,
    ...(decision.approved ? {} : { error: "审核未通过" }),
  };
};
