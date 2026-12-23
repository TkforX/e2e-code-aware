const CHAT_COMPLETIONS = "/chat/completions";

/**
 * ChatOpenAI 只要基础地址。
 * 旧配置可能带尾斜杠，或写成完整的 /chat/completions。
 */
export function modelBaseUrl(url: string): string {
  let base = url;
  while (base.endsWith("/")) base = base.slice(0, -1);
  if (base.toLowerCase().endsWith(CHAT_COMPLETIONS)) {
    base = base.slice(0, -CHAT_COMPLETIONS.length);
  }
  return base;
}
