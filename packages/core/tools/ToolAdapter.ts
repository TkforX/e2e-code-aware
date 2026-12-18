import { tool as langchainTool } from "@langchain/core/tools";
import type { Tool } from "./Tool.ts";

/** 把业务工具转成 LangChain tool，Think 节点才能 bindTools。 */
export function toLangChainTool(source: Tool) {
  return langchainTool(
    async (input, runtime) => {
      try {
        const output = await source.execute(input as never, { signal: runtime?.signal });
        return typeof output === "string" ? output : JSON.stringify(output ?? null);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(message || "工具执行失败");
      }
    },
    {
      name: source.name,
      description: source.description,
      schema: source.schema,
    },
  );
}
