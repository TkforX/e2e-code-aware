import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { BrowserSession, BrowserSessionOptions } from "browser";
import {
  addCaseFile,
  approveCaseFile,
  deleteCaseFile,
  listCaseFiles,
  openRevision,
  readCaseFile,
  updateCaseFile,
  writeCaseFile,
  type TestCaseRevision,
} from "e2e";
import { openLibrary } from "store";
import { loadCases, runCases } from "./run.ts";
import { readProject } from "./project.ts";

export interface UiOptions {
  cwd: string;
  dataDir: string;
  port: number;
  createSession: (options: BrowserSessionOptions) => Promise<BrowserSession>;
}

/** 页面只打这些接口。浏览器进程留在 run 里。 */
export async function startUi(options: UiOptions): Promise<void> {
  const caseDir = resolve(options.cwd, "cases");
  const server = createServer((request, response) => {
    void handle(request, response, options, caseDir).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : "请求失败";
      send(response, 500, { error: message });
    });
  });
  await new Promise<void>((resolveListen) => server.listen(options.port, "127.0.0.1", resolveListen));
  console.log(`审核页 http://127.0.0.1:${options.port}`);
  // 命令要一直挂着，页面才能继续审核。
  await new Promise(() => {});
}

async function handle(
  request: IncomingMessage,
  response: ServerResponse,
  options: UiOptions,
  caseDir: string,
): Promise<void> {
  const url = new URL(request.url ?? "/", "http://127.0.0.1");
  if (url.pathname === "/" || url.pathname === "/index.html") {
    const html = await readFile(resolve(options.cwd, "apps/ui/index.html"), "utf8");
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(html);
    return;
  }
  if (url.pathname === "/vue.js") {
    const script = await readFile(resolve(options.cwd, "apps/cli/node_modules/vue/dist/vue.global.js"), "utf8");
    response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
    response.end(script);
    return;
  }
  if (url.pathname === "/app.js") {
    const script = await readFile(resolve(options.cwd, "apps/ui/app.js"), "utf8");
    response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
    response.end(script);
    return;
  }
  if (!url.pathname.startsWith("/api/")) {
    send(response, 404, { error: "没有这个地址" });
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/project") {
    send(response, 200, (await readProject(options.dataDir)) ?? null);
    return;
  }
  if (request.method === "GET" && url.pathname === "/api/documents") {
    const library = openLibrary(join(options.dataDir, "e2e.sqlite"));
    try {
      const project = await readProject(options.dataDir);
      const documents = project ? library.listDocuments(project.id) : [];
      send(
        response,
        200,
        documents.map((document) => ({
          ...document,
          slices: library.listSlices(document.id, document.version),
        })),
      );
    } finally {
      library.close();
    }
    return;
  }
  if (request.method === "GET" && url.pathname === "/api/cases") {
    send(response, 200, await listCaseFiles(caseDir));
    return;
  }
  if (request.method === "GET" && url.pathname === "/api/suggestions") {
    const library = openLibrary(join(options.dataDir, "e2e.sqlite"));
    try {
      const cases = await listCaseFiles(caseDir);
      send(response, 200, cases.flatMap((testCase) => library.listSuggestions(testCase.id)));
    } finally {
      library.close();
    }
    return;
  }
  if (request.method === "POST" && url.pathname.startsWith("/api/cases/")) {
    const [, , , id, action] = url.pathname.split("/");
    if (!id) throw new Error("缺少用例 id");
    const body = await readJson(request);
    if (action === "approve") send(response, 200, await approveCaseFile(caseDir, id));
    else if (action === "update") send(response, 200, await updateCaseFile(caseDir, id, body as TestCaseRevision));
    else if (action === "delete") send(response, 200, { deleted: (await deleteCaseFile(caseDir, id)) ?? null });
    else throw new Error("没有这个审核动作");
    return;
  }
  if (request.method === "POST" && url.pathname === "/api/cases") {
    const body = (await readJson(request)) as Parameters<typeof addCaseFile>[1];
    send(response, 200, await addCaseFile(caseDir, body));
    return;
  }
  if (request.method === "POST" && url.pathname.startsWith("/api/suggestions/") && url.pathname.endsWith("/accept")) {
    const id = decodeURIComponent(url.pathname.slice("/api/suggestions/".length, -"/accept".length));
    send(response, 200, await acceptSuggestion(options.dataDir, caseDir, id));
    return;
  }
  if (request.method === "POST" && url.pathname === "/api/run") {
    const body = (await readJson(request)) as { caseId?: string };
    const project = await readProject(options.dataDir);
    const cases = body.caseId ? [await readCaseFile(join(caseDir, `${body.caseId}.json`))] : await loadCases(caseDir);
    const result = await runCases(
      cases.filter((testCase) => testCase.status === "approved"),
      {
        dataDir: options.dataDir,
        baseURL: project?.baseUrl,
        ignoreHTTPSErrors: false,
        headless: true,
        files: new Map(),
      },
      { createSession: options.createSession },
    );
    send(response, 200, result);
    return;
  }
  send(response, 404, { error: "没有这个地址" });
}

async function acceptSuggestion(dataDir: string, caseDir: string, id: string) {
  const library = openLibrary(join(dataDir, "e2e.sqlite"));
  try {
    const cases = await listCaseFiles(caseDir);
    const suggestion = cases.flatMap((testCase) => library.listSuggestions(testCase.id)).find((item) => item.id === id);
    if (!suggestion) throw new Error("没有这条定位建议");
    const current = await readCaseFile(join(caseDir, `${suggestion.caseId}.json`));
    const steps = current.steps.map((step) =>
      step.id === suggestion.stepId && "target" in step.action
        ? { ...step, action: { ...step.action, target: suggestion.target as typeof step.action.target } }
        : step,
    );
    const next = current.status === "approved" ? openRevision(current, { steps }) : current;
    await writeCaseFile(caseDir, next);
    library.setSuggestionStatus(id, "accepted");
    return next;
  } finally {
    library.close();
  }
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
