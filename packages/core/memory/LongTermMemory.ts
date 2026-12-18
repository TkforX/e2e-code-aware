import type { BaseStore } from "@langchain/langgraph";
import { randomUUID } from "node:crypto";

const KINDS = ["preference", "convention", "accountRule", "businessRule", "correction"] as const;

export type MemoryKind = (typeof KINDS)[number];

/** 跨线程的长期记忆。只存确认过的文本，底下是 LangGraph Store。 */
export class LongTermMemory {
  constructor(private readonly store: BaseStore | undefined) {}

  async put(projectId: string, kind: MemoryKind, text: string): Promise<void> {
    if (!this.store) return;
    await this.store.put([projectId, kind], randomUUID(), { text });
  }

  async list(projectId: string): Promise<string[]> {
    if (!this.store) return [];
    const groups = await Promise.all(KINDS.map((kind) => this.store!.search([projectId, kind])));
    return groups.flat().map((item) => String(item.value.text ?? "")).filter((text) => text.length > 0);
  }
}
