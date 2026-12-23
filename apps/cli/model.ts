import type { CaseDraftModel, GenerateCasesInput, ModelDraft } from "e2e";

/** 有模型地址时走兼容接口。没有时不能生成，避免假装已经起草。 */
export function createHttpCaseModel(env: NodeJS.ProcessEnv): CaseDraftModel | undefined {
  const url = env.E2E_MODEL_URL?.trim();
  if (!url) return undefined;
  return {
    async draft(input: GenerateCasesInput) {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(env.E2E_MODEL_KEY ? { authorization: `Bearer ${env.E2E_MODEL_KEY}` } : {}),
        },
        body: JSON.stringify({
          model: env.E2E_MODEL_NAME ?? "default",
          input,
        }),
      });
      if (!response.ok) throw new Error(`模型返回 ${response.status}`);
      const body = (await response.json()) as { cases?: ModelDraft[] };
      if (!Array.isArray(body.cases)) throw new Error("模型没有返回 cases");
      return body.cases;
    },
  };
}
