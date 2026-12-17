export const agentStates = [
  "idle",
  "running",
  "waiting_model",
  "waiting_tool",
  "completed",
  "failed",
  "cancelled",
] as const;

export type AgentState = (typeof agentStates)[number];

const NEXT: Record<AgentState, readonly AgentState[]> = {
  idle: ["running", "cancelled"],
  running: ["waiting_model", "failed", "cancelled"],
  waiting_model: ["waiting_tool", "completed", "failed", "cancelled"],
  waiting_tool: ["running", "failed", "cancelled"],
  completed: [],
  failed: [],
  cancelled: [],
};

export function transitionAgentState(from: AgentState, to: AgentState): void {
  if (!NEXT[from].includes(to)) throw new Error(`不能从 ${from} 进入 ${to}`);
}
