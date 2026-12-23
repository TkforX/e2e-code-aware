import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { BrowserSessionOptions } from "browser";
import { approveCase, createDraftCase } from "e2e";
import { openLibrary } from "store";
import { afterEach, expect, test } from "vitest";
import { writeProject } from "./project.ts";
import { listenUi } from "./uiServer.ts";

const dirs: string[] = [];
const servers: Array<{ close: () => void }> = [];

afterEach(async () => {
  for (const server of servers.splice(0)) server.close();
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

test("审核页由 Vue 工程提供", async () => {
  const dir = await mkdtemp(join(tmpdir(), "e2e-review-page-"));
  dirs.push(dir);
  const server = await listenUi({
    cwd: dir,
    dataDir: join(dir, "data"),
    port: 0,
    createSession: async () => {
      throw new Error("审核页测试不打开浏览器");
    },
  });
  servers.push(server);
  const page = await fetch(`${serverUrl(server)}/`);
  const html = await page.text();
  expect(page.status).toBe(200);
  expect(html).toContain('id="app"');
  expect(html).toContain("/src/main.ts");
});

test("改草稿不升版本，改已通过的用例会开出下一版草稿", async () => {
  const dir = await mkdtemp(join(tmpdir(), "e2e-review-api-"));
  dirs.push(dir);
  const server = await listenUi({
    cwd: dir,
    dataDir: join(dir, "data"),
    port: 0,
    createSession: async () => {
      throw new Error("审核接口测试不打开浏览器");
    },
  });
  servers.push(server);
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("审核页没有端口");
  const base = `http://127.0.0.1:${address.port}`;

  const created = await post(`${base}/api/cases`, draftBody("login", "登录"));
  expect(created).toMatchObject({ status: "draft", version: 1 });

  const renamed = await post(`${base}/api/cases/login/update`, { name: "账号登录" });
  expect(renamed).toMatchObject({ status: "draft", version: 1, name: "账号登录" });

  await post(`${base}/api/cases/login/approve`, {});
  const revised = await post(`${base}/api/cases/login/update`, { name: "账号登录（改）" });
  expect(revised).toMatchObject({ status: "draft", version: 2, name: "账号登录（改）" });
});

test("报告刷新后还在，截图只能读 artifacts 里的文件", async () => {
  const dir = await mkdtemp(join(tmpdir(), "e2e-review-report-"));
  dirs.push(dir);
  await writeProject(join(dir, "data"), {
    id: "local",
    name: "北辰订单台",
    baseUrl: "http://127.0.0.1:4173",
    loginMethod: "password",
  });
  await mkdir(join(dir, "cases"), { recursive: true });
  const approved = approveCase(
    createDraftCase({
      id: "login",
      projectId: "local",
      name: "登录",
      origin: "document",
      sourceDocumentIds: ["manual"],
      steps: [
        {
          id: "open",
          description: "打开",
          action: { type: "navigate", url: "/login.html" },
          expectedResult: "看到登录",
          assertions: [{ type: "url", expected: "/login.html" }],
        },
      ],
    }),
  );
  await writeFile(join(dir, "cases", "login.json"), `${JSON.stringify(approved, null, 2)}\n`);

  const server = await listenUi({
    cwd: dir,
    dataDir: join(dir, "data"),
    port: 0,
    createSession: async (options) => fakeSession(options),
  });
  servers.push(server);
  const base = serverUrl(server);

  await post(`${base}/api/run`, { caseId: "login" });
  const reports = (await getJson(`${base}/api/reports`)) as Array<{
    report: { steps: Array<{ assertionPassed?: boolean; screenshotPath?: string }> };
  }>;
  expect(reports[0]?.report.steps[0]?.assertionPassed).toBe(true);
  const shot = reports[0]?.report.steps[0]?.screenshotPath ?? "";
  expect(shot).toContain(join(dir, "data", "artifacts"));

  const image = await fetch(`${base}/api/screenshot?path=${encodeURIComponent(shot)}`);
  expect(image.status).toBe(200);
  const denied = await fetch(`${base}/api/screenshot?path=${encodeURIComponent(join(dir, "secret.txt"))}`);
  expect(denied.status).toBe(403);

  const library = openLibrary(join(dir, "data", "e2e.sqlite"));
  expect(library.getTask("generate")?.status).toBe("completed");
  library.close();
});

test("storageState 项目执行时把状态文件交给会话", async () => {
  const dir = await mkdtemp(join(tmpdir(), "e2e-review-state-"));
  dirs.push(dir);
  await writeFile(join(dir, "state.json"), "{}\n");
  await writeProject(join(dir, "data"), {
    id: "local",
    name: "北辰订单台",
    baseUrl: "http://127.0.0.1:4173",
    loginMethod: "storageState",
    storageStatePath: "state.json",
  });
  await mkdir(join(dir, "cases"), { recursive: true });
  await writeFile(
    join(dir, "cases", "login.json"),
    `${JSON.stringify(
      approveCase(
        createDraftCase({
          id: "login",
          projectId: "local",
          name: "登录",
          origin: "document",
          sourceDocumentIds: ["manual"],
          steps: [
            {
              id: "open",
              description: "打开",
              action: { type: "navigate", url: "/login.html" },
              expectedResult: "看到登录",
              assertions: [],
            },
          ],
        }),
      ),
      null,
      2,
    )}\n`,
  );

  const sessions: BrowserSessionOptions[] = [];
  const server = await listenUi({
    cwd: dir,
    dataDir: join(dir, "data"),
    port: 0,
    createSession: async (options) => {
      sessions.push(options);
      return fakeSession(options);
    },
  });
  servers.push(server);
  await post(`${serverUrl(server)}/api/run`, { caseId: "login" });
  expect(sessions[0]?.storageState).toBe(join(dir, "state.json"));
});

test("通过全部草稿后任务进入 ready，缺状态文件时停在 waiting_resources", async () => {
  const dir = await mkdtemp(join(tmpdir(), "e2e-review-task-"));
  dirs.push(dir);
  await writeProject(join(dir, "data"), {
    id: "local",
    name: "北辰订单台",
    baseUrl: "http://127.0.0.1:4173",
    loginMethod: "storageState",
    storageStatePath: "missing.json",
  });
  const server = await listenUi({
    cwd: dir,
    dataDir: join(dir, "data"),
    port: 0,
    createSession: async () => {
      throw new Error("缺资源时不打开浏览器");
    },
  });
  servers.push(server);
  const base = serverUrl(server);
  await post(`${base}/api/cases`, draftBody("login", "登录"));
  await post(`${base}/api/cases/login/approve`, {});
  const waiting = (await getJson(`${base}/api/task`)) as { status: string };
  expect(waiting.status).toBe("waiting_resources");

  await writeFile(join(dir, "missing.json"), "{}\n");
  await post(`${base}/api/cases/login/update`, { name: "登录" });
  await post(`${base}/api/cases/login/approve`, {});
  const ready = (await getJson(`${base}/api/task`)) as { status: string };
  expect(ready.status).toBe("ready");
});

function draftBody(id: string, name: string) {
  return {
    id,
    projectId: "local",
    name,
    origin: "document",
    sourceDocumentIds: ["manual"],
    steps: [
      {
        id: "open",
        description: "打开",
        action: { type: "navigate", url: "/login.html" },
        expectedResult: "看到登录",
        assertions: [],
      },
    ],
  };
}

async function post(url: string, body: unknown) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(text);
  return JSON.parse(text) as { status: string; version: number; name: string };
}

async function getJson(url: string) {
  const response = await fetch(url);
  const text = await response.text();
  if (!response.ok) throw new Error(text);
  return JSON.parse(text) as unknown;
}

function serverUrl(server: { address: () => import("node:net").AddressInfo | string | null }): string {
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("审核页没有端口");
  return `http://127.0.0.1:${address.port}`;
}

function fakeSession(options: BrowserSessionOptions) {
  return {
    tools: {
      navigate: async () => ({ ok: true, durationMs: 1 }),
      screenshot: async () => {
        const path = join(options.artifactDir, "shot.png");
        await mkdir(options.artifactDir, { recursive: true });
        await writeFile(path, "png");
        return { ok: true, durationMs: 1, data: { path } };
      },
      assert: async () => ({ ok: true, passed: true, durationMs: 1 }),
    },
    networkLog: () => [],
    consoleLog: () => [],
    close: async () => {},
    artifactDir: options.artifactDir,
  } as never;
}
