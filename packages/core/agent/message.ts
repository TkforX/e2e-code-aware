export interface ToolCall {
  id: string;
  name: string;
  input: unknown;
}

export type AgentMessage =
  | { id: string; role: "system"; content: string }
  | { id: string; role: "user"; content: string }
  | { id: string; role: "assistant"; content: string; toolCalls?: readonly ToolCall[] }
  | { id: string; role: "tool"; toolCallId: string; name: string; ok: boolean; content: string };
