import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { ChatOpenAI } from "@langchain/openai";
import type { PageJudge } from "browser";
import { requireModelConfig } from "./env.ts";
import { modelBaseUrl } from "./modelUrl.ts";

/** 规则断言处理不了时，才让模型看当前地址和预期。没有模型配置时不要调用。 */
export function createPageJudge(env: NodeJS.ProcessEnv): PageJudge {
  const config = requireModelConfig(env);
  const model = new ChatOpenAI({
    apiKey: config.key,
    model: config.name,
    temperature: 0,
    timeout: 60_000,
    maxRetries: 0,
    configuration: { baseURL: modelBaseUrl(config.url) },
  });
  return async ({ expected, url }) => {
    const response = await model.invoke([
      new SystemMessage("只回答 yes 或 no。yes 表示当前页面满足预期，no 表示不满足。不要解释。"),
      new HumanMessage(`当前地址：${url}\n预期：${expected}`),
    ]);
    const text = typeof response.text === "string" ? response.text.trim().toLowerCase() : "";
    if (text.startsWith("yes")) return true;
    if (text.startsWith("no")) return false;
    throw new Error("模型没有判断出结果");
  };
}
