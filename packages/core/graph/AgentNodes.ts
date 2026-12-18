import { planNode } from "../nodes/PlanNode.ts";
import { reviewNode } from "../nodes/ReviewNode.ts";
import { summaryNode } from "../nodes/SummaryNode.ts";
import { thinkNode } from "../nodes/ThinkNode.ts";
import { toolNode } from "../nodes/ToolNode.ts";

/** 主图上的节点。工具节点的图在 AgentSubgraphs 里编译。 */
export const agentNodes = {
  plan: planNode,
  think: thinkNode,
  tools: toolNode,
  review: reviewNode,
  summary: summaryNode,
};
