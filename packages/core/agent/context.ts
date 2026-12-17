import type { ToolRegistry } from "../tools/registry.ts";
import type { Memory } from "./memory.ts";
import { transitionAgentState, type AgentState } from "./state.ts";

export interface AgentContextOptions {
  memory: Memory;
  registry: ToolRegistry;
  signal: AbortSignal;
  maxSteps: number;
}

/** 一轮调度能看到的状态。循环自己改 state 和 step，工具只读。 */
export class AgentContext {
  state: AgentState = "idle";
  step = 0;

  constructor(readonly options: AgentContextOptions) {
    if (!Number.isInteger(options.maxSteps) || options.maxSteps < 1) {
      throw new Error("maxSteps 必须是正整数");
    }
  }

  get memory(): Memory {
    return this.options.memory;
  }

  get registry(): ToolRegistry {
    return this.options.registry;
  }

  get signal(): AbortSignal {
    return this.options.signal;
  }

  get maxSteps(): number {
    return this.options.maxSteps;
  }

  transition(next: AgentState): void {
    transitionAgentState(this.state, next);
    this.state = next;
  }
}
