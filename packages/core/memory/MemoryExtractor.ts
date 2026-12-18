export interface MemoryCandidate {
  kind: "preference" | "convention" | "accountRule" | "businessRule" | "correction";
  text: string;
}

const SECRET = /密码|password|cookie|token|secret/i;

/** 从确认过的文本里抽出可以跨会话保留的句子。含密钥的整段丢掉。 */
export class MemoryExtractor {
  extract(text: string): MemoryCandidate[] {
    const trimmed = text.trim();
    if (!trimmed || SECRET.test(trimmed)) return [];
    return [{ kind: "preference", text: trimmed }];
  }
}
