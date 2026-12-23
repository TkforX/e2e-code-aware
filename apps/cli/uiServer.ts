import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import type { BrowserSession, BrowserSessionOptions } from "browser";
import {
  addCaseFile,
  approveCaseFile,
  deleteCaseFile,
  listCaseFiles,
  readCaseFile,
  updateCaseFile,
  type TestCaseRevision,
  type TestReport,
} from "e2e";
import { openLibrary, openStore } from "store";
import { loadCases, runCases } from "./run.ts";
import { readProject } from "./project.ts";
import { isEnoent } from "./fsError.ts";
import { missingRunResource, readTaskStatus, refreshTaskStatus, saveTaskStatus } from "./task.ts";

export interface UiOptions {
  cwd: string;
  dataDir: string;
  port: number;
  createSession: (options: BrowserSessionOptions) => Promise<BrowserSession>;
}

/** 页面只打这些接口。浏览器进程留在 run 里。 */
export async function startUi(options: UiOptions): Promise<void> {
  const server = await listenUi(options);
  console.log(`审核页 http://127.0.0.1:${options.port}`);
  // 命令要一直挂着，页面才能继续审核。
  await new Promise(() => {});
  server.close();
}

export async function listenUi(options: UiOptions) {
  const caseDir = resolve(options.cwd, "cases");
  const server = createServer((request, response) => {
    void handle(request, response, options, caseDir).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : "请求失败";
      if (!response.headersSent) send(response, 500, { error: message });
    });
  });
  await new Promise<void>((resolveListen) => server.listen(options.port, "127.0.0.1", resolveListen));
  return server;
}

async function handle(
  request: IncomingMessage,
  response: ServerResponse,
  options: UiOptions,
  caseDir: string,
): Promise<void> {
  const url = new URL(request.url ?? "/", "http://127.0.0.1");
  if (await sendStatic(response, options, url.pathname)) return;
  if (!url.pathname.startsWith("/api/")) {
    send(response, 404, { error: "没有这个地址" });
    return;
  }
  if (await sendApi(request, response, options, caseDir, url)) return;
  send(response, 404, { error: "没有这个地址" });
}

async function sendStatic(response: ServerResponse, options: UiOptions, pathname: string): Promise<boolean> {
  if (pathname === "/" || pathname === "/index.html") {
    await sendText(response, resolve(options.cwd, "apps/ui/index.html"), "text/html; charset=utf-8");
    return true;
  }
  if (pathname === "/vue.js") {
    await sendText(
      response,
      resolve(options.cwd, "apps/cli/node_modules/vue/dist/vue.global.js"),
      "text/javascript; charset=utf-8",
    );
    return true;
  }
  if (pathname === "/app.js") {
    await sendText(response, resolve(options.cwd, "apps/ui/app.js"), "text/javascript; charset=utf-8");
    return true;
  }
  return false;
}

async function sendApi(
  request: IncomingMessage,
  response: ServerResponse,
  options: UiOptions,
  caseDir: string,
  url: URL,
): Promise<boolean> {
  if (request.method === "GET" && url.pathname === "/api/project") {
    send(response, 200, (await readProject(options.dataDir)) ?? null);
    return true;
  }
  if (request.method === "GET" && url.pathname === "/api/task") {
    send(response, 200, { status: readTaskStatus(options.dataDir) ?? null });
    return true;
  }
  if (request.method === "GET" && url.pathname === "/api/documents") {
    send(response, 200, await listDocuments(options.dataDir));
    return true;
  }
  if (request.method === "GET" && url.pathname === "/api/cases") {
    send(response, 200, await listCaseFiles(caseDir));
    return true;
  }
  if (request.method === "GET" && url.pathname === "/api/suggestions") {
    send(response, 200, await listSuggestions(options.dataDir, caseDir));
    return true;
  }
  if (request.method === "GET" && url.pathname === "/api/reports") {
    send(response, 200, await listReports(options.dataDir, caseDir));
    return true;
  }
  if (request.method === "GET" && url.pathname.startsWith("/api/reports/")) {
    const id = decodeURIComponent(url.pathname.slice("/api/reports/".length));
    send(response, 200, await readReport(options.dataDir, caseDir, id));
    return true;
  }
  if (request.method === "GET" && url.pathname === "/api/screenshot") {
    await sendScreenshot(response, options.dataDir, url.searchParams.get("path") ?? "");
    return true;
  }
  if (request.method === "POST" && url.pathname.startsWith("/api/cases/")) {
    send(response, 200, await reviewCase(request, options, caseDir, url.pathname));
    return true;
  }
  if (request.method === "POST" && url.pathname === "/api/cases") {
    const body = (await readJson(request)) as Parameters<typeof addCaseFile>[1];
    const created = await addCaseFile(caseDir, body);
    await refreshTaskStatus(options.dataDir, options.cwd, process.env);
    send(response, 200, created);
    return true;
  }
  if (request.method === "POST" && url.pathname === "/api/run") {
    send(response, 200, await runApproved(request, options, caseDir));
    return true;
  }
  return false;
}

async function sendText(response: ServerResponse, filePath: string, contentType: string): Promise<void> {
  const text = await readFile(filePath, "utf8");
  response.writeHead(200, { "content-type": contentType });
  response.end(text);
}

async function listDocuments(dataDir: string) {
  const library = openLibrary(join(dataDir, "e2e.sqlite"));
  try {
    const project = await readProject(dataDir);
    const documents = project ? library.listDocuments(project.id) : [];
    return documents.map((document) => ({
      ...document,
      slices: library.listSlices(document.id, document.version),
    }));
  } finally {
    library.close();
  }
}

async function listSuggestions(dataDir: string, caseDir: string) {
  const library = openLibrary(join(dataDir, "e2e.sqlite"));
  try {
    const cases = await listCaseFiles(caseDir);
    return cases.flatMap((testCase) => library.listSuggestions(testCase.id));
  } finally {
    library.close();
  }
}

async function reviewCase(
  request: IncomingMessage,
  options: UiOptions,
  caseDir: string,
  pathname: string,
): Promise<unknown> {
  const [, , , id, action] = pathname.split("/");
  if (!id) throw new Error("缺少用例 id");
  const body = await readJson(request);
  let result: unknown;
  if (action === "approve") result = await approveCaseFile(caseDir, id);
  else if (action === "update") result = await updateCaseFile(caseDir, id, body as TestCaseRevision);
  else if (action === "delete") result = { deleted: (await deleteCaseFile(caseDir, id)) ?? null };
  else throw new Error("没有这个审核动作");
  // 先改任务状态再响应，页面接着读到的才是新状态。
  await refreshTaskStatus(options.dataDir, options.cwd, process.env);
  return result;
}

async function runApproved(request: IncomingMessage, options: UiOptions, caseDir: string) {
  const body = (await readJson(request)) as { caseId?: string };
  const project = await readProject(options.dataDir);
  const cases = body.caseId ? [await readCaseFile(join(caseDir, `${body.caseId}.json`))] : await loadCases(caseDir);
  const approved = cases.filter((testCase) => testCase.status === "approved");
  if (project) {
    const missing = await missingRunResource(options.dataDir, options.cwd, project, approved, process.env);
    if (missing) {
      saveTaskStatus(options.dataDir, project.id, "waiting_resources");
      throw new Error(missing);
    }
  }
  return runCases(
    approved,
    {
      dataDir: options.dataDir,
      baseURL: project?.baseUrl,
      ignoreHTTPSErrors: false,
      headless: true,
      storageState: project?.storageStatePath ? resolve(options.cwd, project.storageStatePath) : undefined,
      files: new Map(),
      caseDir,
      visualRoot: options.cwd,
    },
    { createSession: options.createSession },
  );
}

async function listReports(dataDir: string, caseDir: string) {
  const store = openStore(join(dataDir, "e2e.sqlite"));
  try {
    const cases = await listCaseFiles(caseDir);
    const names = new Map(cases.map((testCase) => [testCase.id, testCase.name]));
    const reports = [];
    for (const execution of store.list()) {
      if (!execution.reportPath) continue;
      try {
        reports.push({
          name: names.get(execution.testCaseId) ?? execution.testCaseId,
          reportPath: execution.reportPath,
          report: JSON.parse(await readFile(execution.reportPath, "utf8")) as TestReport,
        });
      } catch (error) {
        // 库里有记录但报告文件丢了，跳过这一条，页面还能看其余报告。
        if (!isEnoent(error)) throw error;
      }
    }
    return reports;
  } finally {
    store.close();
  }
}

async function readReport(dataDir: string, caseDir: string, id: string) {
  const found = (await listReports(dataDir, caseDir)).find((item) => item.report.id === id);
  if (!found) throw new Error("没有这份报告");
  return found;
}

async function sendScreenshot(response: ServerResponse, dataDir: string, requested: string): Promise<void> {
  const artifacts = resolve(dataDir, "artifacts");
  const filePath = resolve(requested);
  if (!requested || (filePath !== artifacts && !filePath.startsWith(artifacts + sep))) {
    send(response, 403, { error: "只能读取这次执行留下的截图" });
    return;
  }
  const bytes = await readFile(filePath);
  const type = extname(filePath) === ".png" ? "image/png" : "application/octet-stream";
  response.writeHead(200, { "content-type": type });
  response.end(bytes);
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  if (chunks.length === 0) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
}

function send(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
}
