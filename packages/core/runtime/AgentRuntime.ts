import { HumanMessage } from "@langchain/core/messages";
import { Command, type BaseCheckpointSaver, type BaseStore } from "@langchain/langgraph";
import { buildAgentGraph } from "../graph/AgentGraph.ts";
import { ShortTermMemory } from "../memory/ShortTermMemory.ts";
import { createCheckpointer } from "../persistence/Checkpointer.ts";
import { createMemoryStore } from "../persistence/Store.ts";
import { messageText, type AgentChatModel, type AgentRuntimeContext } from "../state/AgentContext.ts";
import type { AgentStateType } from "../state/AgentState.ts";
import type { ToolRegistry } from "../tools/ToolRegistry.ts";
import type { ExternalKnowledge } from "../context/ContextRetriever.ts";
import type { ReviewDecision } from "../nodes/ReviewNode.ts";
import type { AgentEvent } from "./AgentEvent.ts";

const emptyKnowledge: ExternalKnowledge = {
  async search() {
    return [];
  },
};

export interface AgentRuntimeOptions {
  model: AgentChatModel;
  tools: ToolRegistry;
  knowledge?: ExternalKnowledge;
  checkpointer?: BaseCheckpointSaver;
  store?: BaseStore;
  maxSteps?: number;
}

export interface AgentRun {
  threadId: string;
  status: "completed" | "interrupted" | "failed" | "cancelled";
  summary: string;
  pendingReview?: string;
  error?: string;
  events: AgentEvent[];
}

export class AgentRuntime {
  private readonly graph: ReturnType<typeof buildAgentGraph>;
  private readonly model: AgentChatModel;
  private readonly tools: ToolRegistry;
  private readonly knowledge: ExternalKnowledge;
  private readonly maxSteps: number;

  constructor(private readonly options: AgentRuntimeOptions) {
    this.model = options.model;
    this.tools = options.tools;
    this.knowledge = options.knowledge ?? emptyKnowledge;
    this.maxSteps = options.maxSteps ?? 32;
    this.graph = buildAgentGraph({
      checkpointer: options.checkpointer ?? createCheckpointer(),
      store: options.store ?? createMemoryStore(),
    });
  }

  start(input: { threadId: string; goal: string; projectId: string; signal?: AbortSignal }): Promise<AgentRun> {
    return this.invoke(
      { messages: [new HumanMessage(input.goal)], goal: input.goal },
      input.threadId,
      input.projectId,
      input.signal,
    );
  }

  resume(input: { threadId: string; projectId: string; decision: ReviewDecision; signal?: AbortSignal }): Promise<AgentRun> {
    return this.invoke(new Command({ resume: input.decision }), input.threadId, input.projectId, input.signal);
  }

  async getThread(threadId: string): Promise<AgentStateType | undefined> {
    const memory = new ShortTermMemory(async (id) => {
      const snapshot = await this.graph.getState({ configurable: { thread_id: id } });
      return snapshot.values as AgentStateType;
    }, threadId);
    return memory.read();
  }

  private async invoke(input: unknown, threadId: string, projectId: string, signal?: AbortSignal): Promise<AgentRun> {
    if (signal?.aborted) {
      return { threadId, status: "cancelled", summary: "", events: [{ type: "done", status: "cancelled" }] };
    }
    const context: AgentRuntimeContext = {
      projectId,
      maxSteps: this.maxSteps,
      model: this.model,
      tools: this.tools,
      knowledge: this.knowledge,
    };
    try {
      const result = await this.graph.invoke(input as never, {
        configurable: { thread_id: threadId },
        context,
        signal,
        recursionLimit: this.maxSteps,
      });
      return this.toRun(threadId, result as AgentStateType & { __interrupt__?: InterruptPayload[] });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (signal?.aborted || message === "操作已取消") {
        return { threadId, status: "cancelled", summary: "", events: [{ type: "done", status: "cancelled" }] };
      }
      return {
        threadId,
        status: "failed",
        summary: "",
        error: message,
        events: [{ type: "done", status: "failed", error: message }],
      };
    }
  }

  private toRun(threadId: string, result: AgentStateType & { __interrupt__?: InterruptPayload[] }): AgentRun {
    const events: AgentEvent[] = (result.messages ?? []).map((message) => ({
      type: "message" as const,
      role: message.type ?? "unknown",
      text: messageText(message),
    }));
    const pendingReview = result.__interrupt__?.[0]?.value?.pendingReview;
    if (pendingReview) {
      events.push({ type: "interrupt", pendingReview });
      events.push({ type: "done", status: "interrupted" });
      return { threadId, status: "interrupted", summary: result.summary ?? "", pendingReview, events };
    }
    events.push({ type: "done", status: "completed" });
    return { threadId, status: "completed", summary: result.summary ?? "", events };
  }
}

interface InterruptPayload {
  value?: { pendingReview?: string };
}
