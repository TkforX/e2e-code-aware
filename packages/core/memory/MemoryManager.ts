import { LongTermMemory } from "./LongTermMemory.ts";
import { MemoryExtractor, type MemoryCandidate } from "./MemoryExtractor.ts";

/**
 * 长期记忆只在人确认之后写入。
 * 提取器拒绝的内容（密码、cookie、token）不会进 Store。
 */
export class MemoryManager {
  constructor(
    private readonly memory: LongTermMemory,
    private readonly extractor = new MemoryExtractor(),
  ) {}

  async confirm(input: { projectId: string; text: string }): Promise<{ written: boolean }> {
    const candidates = this.extractor.extract(input.text);
    if (candidates.length === 0) return { written: false };
    for (const candidate of candidates) {
      await this.memory.put(input.projectId, candidate.kind, candidate.text);
    }
    return { written: true };
  }

  async recall(projectId: string): Promise<string[]> {
    return this.memory.list(projectId);
  }

  candidates(text: string): MemoryCandidate[] {
    return this.extractor.extract(text);
  }
}
