import { END, START, StateGraph } from "@langchain/langgraph";
import { AgentContextSchema } from "../state/AgentContext.ts";
import { AgentState } from "../state/AgentState.ts";
import { toolNode } from "../nodes/ToolNode.ts";

/** 工具子图只负责把这一轮的工具调用跑完，返回新增的工具消息。 */
export function buildToolSubgraph() {
  return new StateGraph(AgentState, AgentContextSchema)
    .addNode("run", toolNode)
    .addEdge(START, "run")
    .addEdge("run", END)
    .compile();
}
