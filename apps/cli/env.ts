import { existsSync } from "node:fs";
import { join } from "node:path";

export interface ModelConfig {
  url: string;
  key: string;
  name: string;
}

/** 已有环境变量优先。没有 .env 时什么都不做。 */
export function loadProjectEnv(cwd: string): void {
  const path = join(cwd, ".env");
  if (!existsSync(path)) return;
  process.loadEnvFile(path);
}

export function missingModelEnv(env: NodeJS.ProcessEnv): string[] {
  const missing: string[] = [];
  if (!env.E2E_MODEL_URL?.trim()) missing.push("E2E_MODEL_URL");
  if (!env.E2E_MODEL_KEY?.trim()) missing.push("E2E_MODEL_KEY");
  return missing;
}

export function modelConfigError(env: NodeJS.ProcessEnv): string | undefined {
  const missing = missingModelEnv(env);
  if (missing.length === 0) return undefined;
  return [
    "没有配置模型，不能启动。",
    "请在 .env 或环境变量里写上基础地址和 API key：",
    "  E2E_MODEL_URL=https://api.openai.com/v1",
    "  E2E_MODEL_KEY=你的密钥",
    `缺少：${missing.join("、")}`,
  ].join("\n");
}

export function requireModelConfig(env: NodeJS.ProcessEnv): ModelConfig {
  const error = modelConfigError(env);
  if (error) throw new Error(error);
  const url = env.E2E_MODEL_URL?.trim();
  const key = env.E2E_MODEL_KEY?.trim();
  if (!url || !key) throw new Error(modelConfigError(env) ?? "没有配置模型，不能启动。");
  return {
    url,
    key,
    name: env.E2E_MODEL_NAME?.trim() || "gpt-4o-mini",
  };
}
