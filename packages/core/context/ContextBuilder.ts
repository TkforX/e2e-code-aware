import type { BaseStore } from "@langchain/langgraph";
import { LongTermMemory } from "../memory/LongTermMemory.ts";
import { ContextRetriever, type ExternalKnowledge } from "./ContextRetriever.ts";

/** 思考前拼给模型看的上下文。返回值只用于这次调用，不写回图状态。 */
export class ContextBuilder {
  constructor(
    private readonly longTerm: LongTermMemory,
    private readonly retriever: ContextRetriever,
  ) {}

  static create(store: BaseStore | undefined, knowledge: ExternalKnowledge): ContextBuilder {
    return new ContextBuilder(new LongTermMemory(store), new ContextRetriever(knowledge));
  }

  async build(input: { projectId: string; goal: string }): Promise<string> {
    const [memories, knowledge] = await Promise.all([
      this.longTerm.list(input.projectId),
      this.retriever.retrieve(input.goal),
    ]);
    const parts = [
      memories.length > 0 ? `长期记忆：\n${memories.join("\n")}` : "",
      knowledge.length > 0 ? `外部知识：\n${knowledge.join("\n")}` : "",
    ].filter((part) => part.length > 0);
    return parts.join("\n\n");
  }
}
