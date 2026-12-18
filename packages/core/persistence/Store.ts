import { InMemoryStore, type BaseStore } from "@langchain/langgraph";

/**
 * 跨线程的长期记忆存储。
 * 现在是进程内的 InMemoryStore。以后可以换成数据库实现，命名空间仍然是项目 id 加类别。
 */
export function createMemoryStore(): BaseStore {
  return new InMemoryStore();
}
