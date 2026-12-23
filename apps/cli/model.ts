import { HumanMessage, SystemMessage, type BaseMessage } from "@langchain/core/messages";
import { ChatOpenAI } from "@langchain/openai";
import { modelSourceSliceSchema, testStepSchema, type CaseDraftModel, type GenerateCasesInput, type ModelDraft } from "e2e";
import { z } from "zod";
import { requireModelConfig } from "./env.ts";
import { modelBaseUrl } from "./modelUrl.ts";

const modelDraftSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional(),
  documentId: z.string().min(1),
  sourceSlices: z.array(modelSourceSliceSchema).min(1),
  steps: z.array(testStepSchema).min(1),
});

const modelReplySchema = z.strictObject({
  cases: z.array(modelDraftSchema),
});

const CASE_FORMAT = `{
  "cases": [
    {
      "id": "login",
      "name": "账号密码登录",
      "description": "打开登录页并进入首页",
      "documentId": "manual",
      "sourceSlices": [{ "start": 6, "end": 59 }],
      "steps": [
        {
          "id": "open",
          "description": "打开登录页",
          "action": { "type": "navigate", "url": "/login.html" },
          "expectedResult": "看到登录表单",
          "assertions": [{ "type": "visible", "target": { "label": "账号" } }]
        },
        {
          "id": "account",
          "description": "填写账号",
          "action": { "type": "fill", "target": { "label": "账号" }, "value": "tester" },
          "expectedResult": "账号已填入",
          "assertions": [{ "type": "value", "target": { "label": "账号" }, "expected": "tester" }]
        },
        {
          "id": "submit",
          "description": "点击登录",
          "action": { "type": "click", "target": { "role": "button", "name": "登录" } },
          "expectedResult": "进入首页",
          "assertions": [
            { "type": "url", "expected": "/home.html" },
            { "type": "text", "expected": "欢迎，tester" }
          ]
        }
      ]
    }
  ]
}`;

const SYSTEM_PROMPT = [
  "你根据业务操作手册起草 E2E 测试用例。只返回 JSON，不要 Markdown，不要解释，不要增加下面没有的字段。",
  "返回格式必须和这个示例一致：",
  CASE_FORMAT,
  "约定：",
  "1. 每条用例必须有 id、name、documentId、sourceSlices、steps。description 可选。",
  "2. documentId 必须来自输入。sourceSlices 只写这条用例用到的段落，start 和 end 必须和输入一致。",
  "3. 每步必须有 id、description、action、expectedResult、assertions。assertions 可以是空数组。",
  '4. action 必须是对象，并且带 type。navigate 写 {"type":"navigate","url":"..."}。click 写 {"type":"click","target":{...}}。fill 写 {"type":"fill","target":{...},"value":"..."}。select 写 {"type":"select","target":{...},"value":"..."}。wait 写 {"type":"wait","condition":{"type":"visible","target":{...}}}。snapshot 写 {"type":"snapshot"}。',
  "5. 定位字段叫 target，不要写 locator。target 里用 role 加 name，或 label、text、testId、css。不要写 ref。",
  "6. 断言比较值叫 expected，不要写 value。visible、hidden、value、checked 必须带 target。",
  "7. 密码不要写原文，fill 的 value 写成 $secret:E2E_PASSWORD。",
].join("\n");

/** 用 ChatOpenAI 调 OpenAI 兼容接口。地址和密钥缺一不可。 */
export function createHttpCaseModel(env: NodeJS.ProcessEnv): CaseDraftModel {
  const config = requireModelConfig(env);
  const model = new ChatOpenAI({
    apiKey: config.key,
    model: config.name,
    temperature: 0,
    timeout: 120_000,
    // 生成失败时不要自动重试，避免半次成功半次失败搅在一起。
    maxRetries: 0,
    configuration: { baseURL: modelBaseUrl(config.url) },
  });
  return {
    async draft(input: GenerateCasesInput) {
      const prompt = userPrompt(input);
      logModel("请求", {
        baseURL: modelBaseUrl(config.url),
        model: config.name,
        system: SYSTEM_PROMPT,
        user: prompt,
      });
      try {
        const response = await model.invoke([new SystemMessage(SYSTEM_PROMPT), new HumanMessage(prompt)]);
        const text = readMessageText(response);
        logModel("响应", text);
        return parseModelCases(text);
      } catch (error) {
        logModel("失败", error instanceof Error ? error.message : "模型调用失败");
        throw wrapModelError(error);
      }
    },
  };
}

function userPrompt(input: GenerateCasesInput): string {
  const sources = input.sources
    .map((source) => {
      const heading = source.heading ? ` ${source.heading}` : "";
      const range = source.start !== undefined && source.end !== undefined ? ` ${source.start}-${source.end}` : "";
      return `[${source.documentId}${heading}${range}]\n${source.excerpt}`;
    })
    .join("\n\n");
  return `项目 ${input.projectId} 的手册切片如下。按文档写出可执行草稿。\n\n${sources}`;
}

function parseModelCases(text: string): ModelDraft[] {
  const parsed = modelReplySchema.safeParse(parseJson(text));
  if (!parsed.success) {
    const detail = parsed.error.issues.map((issue) => `${issue.path.join(".") || "cases"}: ${issue.message}`).join("；");
    logModel("解析失败", detail);
    throw new Error("模型没有返回可用的 cases");
  }
  return parsed.data.cases;
}

function logModel(title: string, payload: unknown): void {
  const body = typeof payload === "string" ? payload : JSON.stringify(payload, null, 2);
  console.error(`[llm] ${title}\n${body}`);
}

function readMessageText(message: BaseMessage): string {
  if (typeof message.text === "string" && message.text.trim()) return message.text;
  const content = message.content;
  if (typeof content === "string" && content.trim()) return content;
  if (Array.isArray(content)) {
    const text = content
      .map((part) => (typeof part === "string" ? part : part && typeof part === "object" && "text" in part ? String(part.text) : ""))
      .join("");
    if (text.trim()) return text;
  }
  throw new Error("模型没有返回对话结果");
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(unwrapFence(text.trim())) as unknown;
  } catch {
    throw new Error("模型没有返回 JSON");
  }
}

/** 模型有时把 JSON 包在代码块里。不是整段代码块时，按原文解析。 */
function unwrapFence(text: string): string {
  if (!text.startsWith("```") || !text.endsWith("```") || text.length < 6) return text;
  let inner = text.slice(3, -3);
  if (inner.startsWith("json")) inner = inner.slice(4);
  return inner.trim();
}

function wrapModelError(error: unknown): Error {
  const status = statusOf(error);
  if (status) return new Error(`模型返回 ${status}`);
  return error instanceof Error ? error : new Error("模型调用失败");
}

function statusOf(error: unknown): number | undefined {
  if (!error || typeof error !== "object") return undefined;
  if ("status" in error && typeof error.status === "number") return error.status;
  if ("cause" in error) return statusOf(error.cause);
  return undefined;
}
