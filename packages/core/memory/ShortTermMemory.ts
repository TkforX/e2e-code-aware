import type { BaseCheckpointSaver } from "@langchain/langgraph";
import type { AgentStateType } from "../state/AgentState.ts";

/** 当前线程的检查点。消息、计划和步骤都在图状态里，这里只是读取。 */
export class ShortTermMemory {
  constructor(
    private readonly readState: (threadId: string) => Promise<AgentStateType | undefined>,
    private readonly threadId: string,
  ) {}

  async read(): Promise<AgentStateType | undefined> {
    return this.readState(this.threadId);
  }
}
