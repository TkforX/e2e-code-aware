import { ToolExecutor, type ToolExecution } from "../tools/executor.ts";
import type { ToolRegistry } from "../tools/registry.ts";
import { AgentContext } from "./context.ts";
import type { AgentEvent } from "./event.ts";
import { Memory } from "./memory.ts";
import type { AgentMessage, ToolCall } from "./message.ts";
import type { AgentState } from "./state.ts";

export interface AssistantTurn {
  content?: string;
  toolCalls?: readonly ToolCall[];
}

export interface AgentModel {
  next(input: {
    messages: readonly AgentMessage[];
    tools: ReturnType<ToolRegistry["schemas"]>;
    signal: AbortSignal;
  }): Promise<AssistantTurn>;
}

export interface AgentLoopOptions {
  model: AgentModel;
  registry: ToolRegistry;
  memory?: Memory;
  /** 放进记忆的系统提示。空字符串不会写入。 */
  system?: string;
  signal?: AbortSignal;
  /** 模型调用和工具调用合计。 */
  maxSteps?: number;
  toolTimeoutMs?: number;
  /** 单条工具消息写入记忆前的最大长度。 */
  maxToolChars?: number;
  onEvent?: (event: AgentEvent) => void;
}

export interface AgentRunResult {
  state: "completed" | "failed" | "cancelled";
  error?: string;
  messages: readonly AgentMessage[];
}

const DEFAULT_MAX_STEPS = 32;
const DEFAULT_TOOL_CHARS = 20_000;

/**
 * 模型给出文字就结束。给出工具调用就按顺序执行，结果写回记忆，再问下一次。
 * 不并行。共享一个浏览器会话时，交错的点击和填写会对不上页面。
 */
export class AgentLoop {
  private readonly model: AgentModel;
  private readonly context: AgentContext;
  private readonly executor: ToolExecutor;
  private readonly onEvent: (event: AgentEvent) => void;
  private readonly maxToolChars: number;
  private readonly system?: string;
  private sequence = 0;
  private settled = false;

  constructor(options: AgentLoopOptions) {
    const maxToolChars = options.maxToolChars ?? DEFAULT_TOOL_CHARS;
    if (!Number.isInteger(maxToolChars) || maxToolChars < 1) throw new Error("maxToolChars 必须是正整数");
    this.model = options.model;
    this.onEvent = options.onEvent ?? (() => {});
    this.maxToolChars = maxToolChars;
    this.system = options.system?.trim() ? options.system : undefined;
    this.executor = new ToolExecutor(options.registry, { timeoutMs: options.toolTimeoutMs });
    this.context = new AgentContext({
      memory: options.memory ?? new Memory(),
      registry: options.registry,
      signal: options.signal ?? new AbortController().signal,
      maxSteps: options.maxSteps ?? DEFAULT_MAX_STEPS,
    });
  }

  async run(input: string): Promise<AgentRunResult> {
    if (this.context.state !== "idle") throw new Error("这次循环已经开始");
    if (this.system && !this.context.memory.messages().some((message) => message.role === "system")) {
      this.append({ id: this.nextId("msg"), role: "system", content: this.system });
    }
    this.append({ id: this.nextId("msg"), role: "user", content: input });
    if (this.context.signal.aborted) return this.finish("cancelled");

    this.enter("running");
    try {
      while (!this.settled) {
        if (this.context.signal.aborted) return this.finish("cancelled");
        if (!this.consumeStep()) return this.finish("failed", "已达到最大步数");
        this.enter("waiting_model");
        const turn = await this.model.next({
          messages: this.context.memory.snapshot(),
          tools: this.context.registry.schemas(),
          signal: this.context.signal,
        });
        const calls = toolCallsOf(turn);
        this.append({
          id: this.nextId("msg"),
          role: "assistant",
          content: turn.content ?? "",
          ...(calls.length > 0 ? { toolCalls: calls } : {}),
        });
        if (calls.length === 0) return this.finish("completed");
        this.enter("waiting_tool");
        const stopped = await this.runCalls(calls);
        if (stopped) return stopped;
        this.enter("running");
      }
    } catch (error) {
      if (this.context.signal.aborted) return this.finish("cancelled");
      const message = error instanceof Error ? error.message : String(error);
      return this.finish("failed", message || "模型调用失败");
    }
    return this.finish("failed", "循环已结束");
  }

  private async runCalls(calls: readonly ToolCall[]): Promise<AgentRunResult | undefined> {
    for (const call of calls) {
      if (this.context.signal.aborted) return this.finish("cancelled");
      if (!this.consumeStep()) return this.finish("failed", "已达到最大步数");
      this.onEvent({ type: "tool_call", call });
      const result = await this.executor.execute(call, this.context.signal);
      this.onEvent({ type: "tool_result", call, result });
      this.append({
        id: this.nextId("msg"),
        role: "tool",
        toolCallId: call.id,
        name: call.name,
        ok: result.ok,
        content: toolContent(result, this.maxToolChars),
      });
    }
    return undefined;
  }

  private consumeStep(): boolean {
    if (this.context.step >= this.context.maxSteps) return false;
    this.context.step += 1;
    return true;
  }

  private append(message: AgentMessage): void {
    this.context.memory.append(message);
    this.onEvent({ type: "message", message });
  }

  private enter(state: AgentState): void {
    this.context.transition(state);
    this.onEvent({ type: "state", state });
  }

  private finish(state: "completed" | "failed" | "cancelled", error?: string): AgentRunResult {
    if (!this.settled) {
      this.settled = true;
      this.enter(state);
      this.onEvent({ type: "done", state, ...(error ? { error } : {}) });
    }
    return {
      state: this.context.state as "completed" | "failed" | "cancelled",
      ...(error ? { error } : {}),
      messages: this.context.memory.snapshot(),
    };
  }

  private nextId(prefix: string): string {
    this.sequence += 1;
    return `${prefix}-${this.sequence}`;
  }
}

function toolCallsOf(turn: AssistantTurn): ToolCall[] {
  if (turn.toolCalls === undefined) return [];
  if (!Array.isArray(turn.toolCalls)) throw new Error("模型返回的 toolCalls 不是数组");
  return turn.toolCalls.map((call, index) => ({
    id: call.id || `call-${index + 1}`,
    name: call.name,
    input: call.input,
  }));
}

function toolContent(result: ToolExecution, limit: number): string {
  const payload = result.ok ? (result.output ?? null) : { ok: false, error: result.error };
  let text: string;
  try {
    text = JSON.stringify(payload);
  } catch {
    text = "工具结果无法序列化";
  }
  if (text.length <= limit) return text;
  return `${text.slice(0, limit)}…已截断`;
}
