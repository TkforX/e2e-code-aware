import { createServer } from "node:http";
import { afterEach, expect, test } from "vitest";
import { createHttpCaseModel } from "./model.ts";

const servers: Array<{ close: () => void }> = [];

afterEach(() => {
  for (const server of servers.splice(0)) server.close();
});

test("生成请求带上密钥，并从对话结果里取出草稿", async () => {
  const seen: { url?: string; authorization?: string; body?: string } = {};
  const url = await serve((request, body, response) => {
    seen.url = request.url;
    seen.authorization = request.headers.authorization;
    seen.body = body;
    response.end(
      chatCompletion(
        JSON.stringify({
          cases: [
            {
              id: "login",
              name: "登录",
              documentId: "manual",
              sourceSlices: [{ start: 0, end: 6 }],
              steps: [
                {
                  id: "open",
                  description: "打开登录页",
                  action: { type: "navigate", url: "/login.html" },
                  expectedResult: "看到登录表单",
                  assertions: [{ type: "visible", target: { label: "账号" } }],
                },
              ],
            },
          ],
        }),
      ),
    );
  });

  const drafts = await createHttpCaseModel({
    E2E_MODEL_URL: url,
    E2E_MODEL_KEY: "secret-key",
    E2E_MODEL_NAME: "demo-model",
  }).draft({
    projectId: "local",
    sources: [{ documentId: "manual", excerpt: "打开登录页。", start: 0, end: 6 }],
  });

  expect(seen.url).toBe("/v1/chat/completions");
  expect(seen.authorization).toBe("Bearer secret-key");
  expect(seen.body).toContain("demo-model");
  expect(seen.body).toContain("打开登录页。");
  expect(seen.body).toContain("0-6");
  expect(seen.body).toContain('\\"type\\":\\"navigate\\"');
  expect(seen.body).toContain('\\"target\\"');
  expect(seen.body).toContain('\\"expected\\"');
  expect(seen.body).toContain("不要写 locator");
  expect(seen.body).not.toContain("secret-key");
  expect(drafts).toMatchObject([{ id: "login", documentId: "manual" }]);
});

test("模型把 JSON 包在代码块里也能读出来", async () => {
  const url = await serve((_request, _body, response) => {
    response.end(
      chatCompletion(
        "```json\n{\"cases\":[{\"id\":\"login\",\"name\":\"登录\",\"documentId\":\"manual\",\"sourceSlices\":[{\"start\":0,\"end\":6}],\"steps\":[{\"id\":\"open\",\"description\":\"打开登录页\",\"action\":{\"type\":\"navigate\",\"url\":\"/login.html\"},\"expectedResult\":\"看到登录表单\",\"assertions\":[]}]}]}\n```",
      ),
    );
  });

  const drafts = await createHttpCaseModel({ E2E_MODEL_URL: url, E2E_MODEL_KEY: "k" }).draft({
    projectId: "local",
    sources: [{ documentId: "manual", excerpt: "打开登录页。", start: 0, end: 6 }],
  });
  expect(drafts[0]?.id).toBe("login");
});

function chatCompletion(content: string): string {
  return JSON.stringify({
    id: "chatcmpl-test",
    object: "chat.completion",
    created: 1,
    model: "demo-model",
    choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
  });
}

async function serve(
  handler: (
    request: import("node:http").IncomingMessage,
    body: string,
    response: import("node:http").ServerResponse,
  ) => void,
): Promise<string> {
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk) => chunks.push(chunk as Buffer));
    request.on("end", () => {
      response.setHeader("content-type", "application/json");
      handler(request, Buffer.concat(chunks).toString("utf8"), response);
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("模型服务没有端口");
  return `http://127.0.0.1:${address.port}/v1`;
}
