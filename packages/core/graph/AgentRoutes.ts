import { AIMessage } from "@langchain/core/messages";
import { messageText } from "../state/AgentContext.ts";
import type { AgentStateType } from "../state/AgentState.ts";

export function afterThink(state: Pick<AgentStateType, "messages">): "tools" | "review" | "summarize" {
  const last = state.messages.at(-1);
  if (last && AIMessage.isInstance(last) && (last.tool_calls?.length ?? 0) > 0) return "tools";
  if (last && messageText(last).includes("需要审核")) return "review";
  return "summarize";
}

export function afterReview(): "think" {
  return "think";
}
