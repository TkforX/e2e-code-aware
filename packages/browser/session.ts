import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { z } from "zod";
import { indexSnapshotRefs, type RefRecord } from "./locator/refs.ts";
import type { ToolContext } from "./runtime/context.ts";
import { createTools } from "./tools/index.ts";
import {
  CONSOLE_LOG_LIMIT,
  DEFAULT_TIMEOUT_MS,
  NETWORK_LOG_LIMIT,
  type BrowserTools,
  type ConsoleEntry,
  type DialogAction,
  type NetworkEntry,
  type PageInfo,
} from "./types.ts";

export interface BrowserSessionOptions {
  /** 截图和快照写到这个目录 */
  artifactDir: string;
  timeoutMs?: number;
  /** 取消时会停掉正在进行的浏览器操作，并关闭本次会话 */
  signal?: AbortSignal;
  headless?: boolean;
  baseURL?: string;
  /** Playwright storageState 文件路径 */
  storageState?: string;
  /**
   * 内网证书常常不是公共 CA 签发的。
   * Playwright 自带的 Chromium 不读系统钥匙串，需要显式放开。
   */
  ignoreHTTPSErrors?: boolean;
  /** 视觉模板的相对路径从这里解析。 */
  visualRoot?: string;
  /** database 断言没写 file 时用这个 SQLite。 */
  databasePath?: string;
  judge?: ToolContext["judge"];
}

export interface BrowserSession {
  tools: BrowserTools;
  networkLog(): NetworkEntry[];
  consoleLog(): ConsoleEntry[];
  close(): Promise<void>;
}

const sessionOptionsSchema = z.object({
  artifactDir: z.string().min(1, "artifactDir 不能为空"),
  timeoutMs: z.number().int().positive().optional(),
  headless: z.boolean().optional(),
  baseURL: z.string().min(1).optional(),
  storageState: z.string().min(1).optional(),
  ignoreHTTPSErrors: z.boolean().optional(),
});

export async function createBrowserSession(options: BrowserSessionOptions): Promise<BrowserSession> {
  const parsed = sessionOptionsSchema.safeParse(options);
  if (!parsed.success) {
    throw new Error(parsed.error.issues.map((issue) => issue.message).join("; "));
  }
  if (options.signal?.aborted) throw new Error("操作已取消");

  const timeoutMs = parsed.data.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  await mkdir(parsed.data.artifactDir, { recursive: true });

  const browser = await chromium.launch({ headless: parsed.data.headless ?? true });
  // 进程真的退出时，异步的 browser.close() 来不及跑，只能同步杀掉子进程。
  const killOnExit = () => killBrowserProcess(browser);
  process.on("exit", killOnExit);

  const network: NetworkEntry[] = [];
  const consoleLog: ConsoleEntry[] = [];
  const pages: Page[] = [];
  let active: Page | undefined;
  let refs = new Map<string, RefRecord>();
  let armedDialog: DialogAction | undefined;
  let armedFile: string | undefined;
  const sessionController = new AbortController();

  function forgetSnapshot(): void {
    refs = new Map();
    armedDialog = undefined;
    armedFile = undefined;
  }

  function attach(page: Page): void {
    if (pages.includes(page)) return;
    pages.push(page);
    watchPage(page);
  }

  function watchPage(page: Page): void {
    page.on("close", () => {
      const index = pages.indexOf(page);
      if (index >= 0) pages.splice(index, 1);
      if (active === page) active = pages[index] ?? pages[index - 1];
    });
    // 挂上监听之后，每个弹窗都必须应答，否则页面会停住。没登记就关掉。
    page.on("dialog", (dialog) => {
      const instruction = armedDialog;
      armedDialog = undefined;
      pushBounded(
        consoleLog,
        { type: "dialog", text: `${dialog.type()}: ${dialog.message()}`, url: safeUrl(page) },
        CONSOLE_LOG_LIMIT,
      );
      const pending =
        instruction?.action === "accept" ? dialog.accept(instruction.promptText) : dialog.dismiss();
      pending.catch(() => {});
    });
    page.on("console", (message) => {
      try {
        pushBounded(
          consoleLog,
          { type: message.type(), text: message.text(), url: safeUrl(page) },
          CONSOLE_LOG_LIMIT,
        );
      } catch {
        // 页面正在关闭时，这条消息可以丢掉。
      }
    });
    page.on("pageerror", (error) => {
      pushBounded(consoleLog, { type: "pageerror", text: error.message, url: safeUrl(page) }, CONSOLE_LOG_LIMIT);
    });
    recordNetwork(page, network);
  }

  let context: BrowserContext;
  try {
    context = await browser.newContext({
      baseURL: parsed.data.baseURL,
      storageState: parsed.data.storageState,
      ignoreHTTPSErrors: parsed.data.ignoreHTTPSErrors ?? false,
      viewport: { width: 1280, height: 720 },
    });
    context.setDefaultTimeout(timeoutMs);
    context.setDefaultNavigationTimeout(timeoutMs);
    context.on("page", attach);
    active = await context.newPage();
    attach(active);
  } catch (error) {
    process.removeListener("exit", killOnExit);
    await browser.close();
    throw error;
  }

  let closed = false;
  let closing: Promise<void> | undefined;
  let screenshotIndex = 0;
  let snapshotIndex = 0;
  const sessionId = Math.random().toString(16).slice(2, 10);
  const onParentAbort = () => sessionController.abort();

  // 取消信号会同步再进一次 close。先把 Promise 放好，避免 browser.close 被调用两次。
  function close(): Promise<void> {
    if (closing) return closing;
    closed = true;
    let resolveClose!: () => void;
    let rejectClose!: (error: unknown) => void;
    closing = new Promise((resolve, reject) => {
      resolveClose = resolve;
      rejectClose = reject;
    });
    options.signal?.removeEventListener("abort", onParentAbort);
    process.removeListener("exit", killOnExit);
    if (!sessionController.signal.aborted) sessionController.abort();
    browser.close().then(
      () => resolveClose(),
      (error: unknown) => rejectClose(error),
    );
    return closing;
  }

  options.signal?.addEventListener("abort", onParentAbort, { once: true });
  sessionController.signal.addEventListener("abort", () => {
    void close();
  }, { once: true });

  function getPage(): Page {
    if (!active || active.isClosed()) throw new Error("浏览器已关闭");
    return active;
  }

  async function listPages(): Promise<PageInfo[]> {
    return Promise.all(
      pages.map(async (page, index) => ({
        index,
        url: safeUrl(page),
        title: await page.title().catch(() => ""),
        active: page === active,
      })),
    );
  }

  async function selectPage(index: number): Promise<void> {
    const page = pages[index];
    if (!page || page.isClosed()) throw new Error("没有这个标签页");
    active = page;
    forgetSnapshot();
    await page.bringToFront();
  }

  async function closePage(index: number | undefined): Promise<void> {
    if (pages.length <= 1) throw new Error("至少保留一个标签页");
    const current = index ?? pages.findIndex((page) => page === active);
    const page = pages[current];
    if (!page) throw new Error("没有这个标签页");
    const closingActive = page === active;
    await page.close();
    if (closingActive) forgetSnapshot();
  }

  async function openPage(url: string | undefined): Promise<void> {
    const page = await context.newPage();
    attach(page);
    active = page;
    forgetSnapshot();
    if (!url) return;
    await page.goto(url, { timeout: timeoutMs, signal: sessionController.signal });
  }

  const toolContext: ToolContext = {
    getPage,
    signal: sessionController.signal,
    timeoutMs,
    isClosed: () => closed,
    nextScreenshotPath: () => join(parsed.data.artifactDir, `screenshot-${sessionId}-${screenshotIndex++}.png`),
    nextSnapshotPath: () => join(parsed.data.artifactDir, `snapshot-${sessionId}-${snapshotIndex++}.yml`),
    replaceRefs(aria) {
      refs = indexSnapshotRefs(aria);
    },
    lookupRef(ref) {
      return refs.get(ref);
    },
    forgetSnapshot,
    listPages,
    selectPage,
    closePage,
    openPage,
    armDialog(action) {
      armedDialog = action;
    },
    armFileChooser(filePath) {
      armedFile = filePath;
    },
    takeArmedFile() {
      const filePath = armedFile;
      armedFile = undefined;
      return filePath;
    },
    consoleLog: () => consoleLog.slice(),
    networkLog: () => network.slice(),
    visualRoot: options.visualRoot,
    databasePath: options.databasePath,
    judge: options.judge,
  };

  return {
    tools: createTools(toolContext),
    networkLog: toolContext.networkLog,
    consoleLog: toolContext.consoleLog,
    close,
  };
}

function recordNetwork(page: Page, network: NetworkEntry[]): void {
  page.on("response", (response) => {
    try {
      pushBounded(
        network,
        {
          url: response.url(),
          method: response.request().method(),
          resourceType: response.request().resourceType(),
          status: response.status(),
        },
        NETWORK_LOG_LIMIT,
      );
    } catch {
      // 页面正在关闭时，响应对象可能已经不可读。
    }
  });
  page.on("requestfailed", (request) => {
    try {
      pushBounded(
        network,
        {
          url: request.url(),
          method: request.method(),
          resourceType: request.resourceType(),
          error: request.failure()?.errorText,
        },
        NETWORK_LOG_LIMIT,
      );
    } catch {
      // 同上，丢掉这一条即可。
    }
  });
}

function pushBounded<T>(items: T[], item: T, limit: number): void {
  if (items.length >= limit) items.shift();
  items.push(item);
}

function safeUrl(page: Page): string {
  try {
    return page.url();
  } catch {
    return "";
  }
}

function killBrowserProcess(browser: Browser): void {
  try {
    // 进程退出时等不到 browser.close()。1.66 的 Browser 已经没有 process()，方法还在时才同步杀子进程。
    const launched = browser as Browser & {
      process?: () => { exitCode: number | null; killed: boolean; kill(signal: NodeJS.Signals): void } | null;
    };
    const child = launched.process?.();
    if (child && child.exitCode === null && !child.killed) child.kill("SIGKILL");
  } catch {
    // 退出钩子里再抛会掩盖原来的退出原因。
  }
}
