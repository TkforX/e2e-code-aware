import type { ToolExecution } from "../tools/executor.ts";
import type { AgentState } from "./state.ts";
import type { AgentMessage, ToolCall } from "./message.ts";

export type AgentEvent =
  | { type: "state"; state: AgentState }
  | { type: "message"; message: AgentMessage }
  | { type: "tool_call"; call: ToolCall }
  | { type: "tool_result"; call: ToolCall; result: ToolExecution }
  | { type: "done"; state: "completed" | "failed" | "cancelled"; error?: string };
