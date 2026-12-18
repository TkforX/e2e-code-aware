import { END, START, StateGraph, type BaseCheckpointSaver, type BaseStore } from "@langchain/langgraph";
import { planNode } from "../nodes/PlanNode.ts";
import { reviewNode } from "../nodes/ReviewNode.ts";
import { summaryNode } from "../nodes/SummaryNode.ts";
import { thinkNode } from "../nodes/ThinkNode.ts";
import { AgentContextSchema } from "../state/AgentContext.ts";
import { AgentState } from "../state/AgentState.ts";
import { afterReview, afterThink } from "./AgentRoutes.ts";
import { buildToolSubgraph } from "./AgentSubgraphs.ts";

export function buildAgentGraph(options: { checkpointer: BaseCheckpointSaver; store: BaseStore }) {
  const toolGraph = buildToolSubgraph();
  return new StateGraph(AgentState, AgentContextSchema)
    .addNode("planTask", planNode)
    .addNode("think", thinkNode)
    .addNode("tools", async (state, config) => {
      const before = state.messages.length;
      const after = await toolGraph.invoke(state, config);
      return { messages: after.messages.slice(before), step: 1 };
    })
    .addNode("review", reviewNode)
    .addNode("summarize", summaryNode)
    .addEdge(START, "planTask")
    .addEdge("planTask", "think")
    .addConditionalEdges("think", afterThink, ["tools", "review", "summarize"])
    .addEdge("tools", "think")
    .addEdge("review", afterReview())
    .addEdge("summarize", END)
    .compile({ checkpointer: options.checkpointer, store: options.store });
}
