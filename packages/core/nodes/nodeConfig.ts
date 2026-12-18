import type { BaseStore } from "@langchain/langgraph";
import type { AgentRuntimeContext } from "../state/AgentContext.ts";
import { readContext } from "../state/AgentContext.ts";

export interface NodeConfig {
  context?: AgentRuntimeContext;
  signal?: AbortSignal;
  store?: BaseStore;
}

export function ensureRunning(config: NodeConfig): AgentRuntimeContext {
  if (config.signal?.aborted) throw new Error("操作已取消");
  return readContext(config);
}
