export type AgentEvent =
  | { type: "message"; role: string; text: string }
  | { type: "interrupt"; pendingReview: string }
  | { type: "done"; status: "completed" | "interrupted" | "failed" | "cancelled"; error?: string };
