import { messageText } from "../state/AgentContext.ts";

/** 对话过长时压成摘要。摘要来自已有消息，不另存一份外部文档。 */
export class ContextCompressor {
  compress(messages: Array<{ content?: unknown; text?: string }>, limit = 4_000): string {
    const joined = messages.map((message) => messageText(message)).filter(Boolean).join("\n");
    if (joined.length <= limit) return joined;
    return joined.slice(joined.length - limit);
  }
}
