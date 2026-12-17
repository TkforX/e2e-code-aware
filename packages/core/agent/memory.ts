import type { AgentMessage } from "./message.ts";

/**
 * 一次运行的对话记录。密钥、Cookie 和账号不要写进来。
 * 超长时丢掉最早的非系统消息，系统提示保留。
 */
export class Memory {
  private readonly items: AgentMessage[] = [];

  constructor(private readonly maxMessages = 200) {
    if (!Number.isInteger(maxMessages) || maxMessages < 1) {
      throw new Error("maxMessages 必须是正整数");
    }
  }

  append(message: AgentMessage): void {
    this.items.push(message);
    this.trim();
  }

  messages(): AgentMessage[] {
    return this.items.slice();
  }

  snapshot(): AgentMessage[] {
    return this.messages();
  }

  private trim(): void {
    while (this.items.length > this.maxMessages) {
      const index = this.items.findIndex((message) => message.role !== "system");
      if (index < 0) return;
      this.items.splice(index, 1);
    }
  }
}
