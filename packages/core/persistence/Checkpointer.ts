import { MemorySaver, type BaseCheckpointSaver } from "@langchain/langgraph";

/**
 * 短期记忆的检查点。
 * 现在是进程内的 MemorySaver。进程退出后的恢复以后换成 SqliteSaver，图本身不用改。
 */
export function createCheckpointer(): BaseCheckpointSaver {
  return new MemorySaver();
}
