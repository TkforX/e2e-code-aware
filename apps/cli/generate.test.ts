import { createServer } from "node:http";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { sliceMarkdown } from "document";
import { openLibrary } from "store";
import { generateDrafts, importDocument, initProject } from "./workspace.ts";

const dirs: string[] = [];
const servers: Array<{ close: () => void }> = [];

afterEach(async () => {
  for (const server of servers.splice(0)) server.close();
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

test("模型返回草稿后写入用例，并带上段落位置", async () => {
  const dir = await prepareProject();
  const slice = sliceMarkdown("manual", await readFile(join(dir, "manual.md"), "utf8"))[0];
  const url = await serveModel((_body, response) => {
    response.end(
      chatReply({
        cases: [
          {
            id: "draft-login",
            name: "登录",
            documentId: "manual",
            sourceSlices: [{ start: slice?.start ?? 0, end: slice?.end ?? 1 }],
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
    );
  });

  const count = await generateDrafts(join(dir, "data"), dir, modelEnv(url));
  expect(count).toBe(1);
  const names = await readdir(join(dir, "cases"));
  expect(names).toEqual(["draft-login.json"]);
  const written = JSON.parse(await readFile(join(dir, "cases", "draft-login.json"), "utf8")) as {
    sourceSlices: Array<{ start: number; end: number }>;
  };
  expect(written.sourceSlices).toEqual([{ documentId: "manual", heading: slice?.heading ?? "", start: slice?.start, end: slice?.end }]);
  const library = openLibrary(join(dir, "data", "e2e.sqlite"));
  expect(library.getTask("generate")?.status).toBe("waiting_review");
  library.close();
});

test("模型失败时任务记为 failed，并且不写出用例", async () => {
  const dir = await prepareProject();
  const url = await serveModel((_body, response) => {
    response.statusCode = 500;
    response.end("no");
  });

  await expect(generateDrafts(join(dir, "data"), dir, modelEnv(url))).rejects.toThrow("模型返回 500");
  await expect(readdir(join(dir, "cases"))).rejects.toMatchObject({ code: "ENOENT" });
  const library = openLibrary(join(dir, "data", "e2e.sqlite"));
  expect(library.getTask("generate")?.status).toBe("failed");
  library.close();
});

test("没有密钥时不能生成，也不写出用例", async () => {
  const dir = await prepareProject();
  await expect(generateDrafts(join(dir, "data"), dir, { E2E_MODEL_URL: "http://127.0.0.1:9" })).rejects.toThrow(
    "缺少：E2E_MODEL_KEY",
  );
  await expect(readdir(join(dir, "cases"))).rejects.toMatchObject({ code: "ENOENT" });
});

async function prepareProject(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "e2e-generate-"));
  dirs.push(dir);
  await initProject(join(dir, "data"), {
    name: "北辰订单台",
    baseUrl: "http://127.0.0.1:4173",
    loginMethod: "password",
  });
  await writeFile(join(dir, "manual.md"), "# 登录\n\n打开登录页。\n");
  await importDocument(join(dir, "data"), "manual.md", dir);
  return dir;
}

function modelEnv(url: string): NodeJS.ProcessEnv {
  return { E2E_MODEL_URL: url, E2E_MODEL_KEY: "test-key" };
}

function chatReply(payload: unknown): string {
  return JSON.stringify({
    id: "chatcmpl-test",
    object: "chat.completion",
    created: 1,
    model: "gpt-4o-mini",
    choices: [{ index: 0, message: { role: "assistant", content: JSON.stringify(payload) }, finish_reason: "stop" }],
  });
}

async function serveModel(
  handler: (body: string, response: import("node:http").ServerResponse) => void,
): Promise<string> {
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk) => chunks.push(chunk as Buffer));
    request.on("end", () => {
      response.setHeader("content-type", "application/json");
      handler(Buffer.concat(chunks).toString("utf8"), response);
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("模型服务没有端口");
  return `http://127.0.0.1:${address.port}`;
}
