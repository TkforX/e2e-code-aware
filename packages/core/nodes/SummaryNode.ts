import type { GraphNode } from "@langchain/langgraph";
import { ContextCompressor } from "../context/ContextCompressor.ts";
import { AgentState } from "../state/AgentState.ts";
import { ensureRunning, type NodeConfig } from "./nodeConfig.ts";

export const summaryNode: GraphNode<typeof AgentState> = async (state, config) => {
  ensureRunning(config as NodeConfig);
  const summary = new ContextCompressor().compress(state.messages);
  return { summary, step: 1 };
};
