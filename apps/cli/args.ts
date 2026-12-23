export interface RunOptions {
  casePath: string;
  baseURL?: string;
  ignoreHTTPSErrors: boolean;
  /** 相对当前目录。真正写文件前再解析成绝对路径。 */
  dataDir: string;
  headless: boolean;
  storageState?: string;
  timeoutMs?: number;
  files: ReadonlyMap<string, string>;
}

export type HelpTopic = "all" | "run" | "help" | "ui" | "init" | "import" | "generate";

export type CliCommand =
  | { type: "help"; topic: HelpTopic }
  | { type: "run"; options: RunOptions }
  | { type: "ui"; dataDir: string; port: number }
  | {
      type: "init";
      dataDir: string;
      name: string;
      baseUrl: string;
      loginMethod: "password" | "storageState";
      storageStatePath?: string;
    }
  | { type: "import"; dataDir: string; docPath: string }
  | { type: "generate"; dataDir: string }
  | { type: "error"; message: string };

const SINGLE_FLAGS = ["--case", "--base-url", "--data-dir", "--storage-state", "--timeout"] as const;

const COMMANDS = [
  ["help", "说明命令和参数"],
  ["init", "写下项目名称、被测地址和登录方式"],
  ["import", "导入一份 Markdown 操作手册"],
  ["generate", "从已导入的手册生成草稿用例"],
  ["ui", "打开本机审核页"],
  ["run", "执行审核通过的用例，用退出码表示成败"],
] as const;

const HELP_TOPICS = new Set<HelpTopic>(["help", "run", "ui", "init", "import", "generate"]);

export function helpText(topic: HelpTopic = "all"): string {
  if (topic === "help") {
    return ["e2e-aware help [命令]", "", "说明命令和参数。不写命令时列出全部。", "", "参数", "  命令    只看这一条"].join("\n");
  }
  if (topic === "run") return runHelp();
  if (topic === "ui") {
    return [
      "e2e-aware ui",
      "",
      "打开本机审核页。页面只调本机接口，不直接开浏览器。",
      "启动前要有 E2E_MODEL_URL 和 E2E_MODEL_KEY。没有这两项时不会启动。",
      "",
      "参数",
      "  --port <端口>    默认 4177",
      "  --data-dir <dir>  默认 .e2e-aware",
    ].join("\n");
  }
  if (topic === "init") {
    return [
      "e2e-aware init --name <名称> --base-url <地址> --login-method password|storageState",
      "",
      "参数",
      "  --name <名称>              项目名称",
      "  --base-url <地址>          被测地址",
      "  --login-method <方式>      password 或 storageState",
      "  --storage-state <file>     login-method 为 storageState 时必填",
    ].join("\n");
  }
  if (topic === "import") return ["e2e-aware import --doc <手册.md>"].join("\n");
  if (topic === "generate") {
    return [
      "e2e-aware generate",
      "",
      "从已导入的手册生成草稿。",
      "需要 E2E_MODEL_URL 和 E2E_MODEL_KEY。没有这两项时不会启动。",
    ].join("\n");
  }
  return [overview(), "", runHelp()].join("\n");
}

function overview(): string {
  return ["e2e-aware <命令>", "", "命令", ...COMMANDS.map(([name, summary]) => `  ${name.padEnd(6)}  ${summary}`)].join("\n");
}

function runHelp(): string {
  return [
    "e2e-aware run --case <用例.json 或目录>",
    "",
    "执行审核通过的用例。不打开审核页。全部通过时退出码为 0，否则为 1。",
    "",
    "参数",
    "  --case <文件或目录>     必填。一条用例，或这一层目录里的全部 json",
    "  --base-url <url>        被测地址。用例里以 / 开头的路径会拼在它的源站后面",
    "  --ignore-https-errors   忽略 HTTPS 证书错误。内网自签证书时使用",
    "  --data-dir <dir>        报告和截图目录，默认 .e2e-aware",
    "  --storage-state <file>  Playwright 的登录状态文件",
    "  --timeout <ms>          单次浏览器操作的超时，正整数",
    "  --file <id>=<path>      上传步骤的 fileId 对应本地文件，可重复",
    "  --headed                显示浏览器窗口",
  ].join("\n");
}

export function parseArgs(argv: readonly string[]): CliCommand {
  const [command, ...rest] = argv;
  if (command === undefined) return { type: "error", message: `要指定命令。\n\n${helpText()}` };
  if (command === "help" || command === "--help" || command === "-h") return parseHelp(rest);
  if (command === "ui") return parseUi(rest);
  if (command === "init") return parseInit(rest);
  if (command === "import") return parseImport(rest);
  if (command === "generate") return parseGenerate(rest);
  if (command !== "run") return { type: "error", message: `没有这个命令：${command}\n\n${helpText()}` };
  if (rest.includes("--help") || rest.includes("-h")) return { type: "help", topic: "run" };

  const single = new Map<string, string>();
  const files = new Map<string, string>();
  let headless = true;
  let ignoreHTTPSErrors = false;

  for (let index = 0; index < rest.length; index += 1) {
    const token = rest[index];
    if (token === undefined) continue;
    if (token === "--headed") {
      headless = false;
      continue;
    }
    if (token === "--ignore-https-errors") {
      ignoreHTTPSErrors = true;
      continue;
    }
    if (!token.startsWith("--")) return { type: "error", message: `多余的参数：${token}\n\n${runHelp()}` };

    const splitAt = token.indexOf("=");
    const flag = splitAt === -1 ? token : token.slice(0, splitAt);
    const inline = splitAt === -1 ? undefined : token.slice(splitAt + 1);
    if (!isValueFlag(flag) && flag !== "--file") {
      return { type: "error", message: `没有这个选项：${flag}\n\n${runHelp()}` };
    }
    const value = inline ?? rest[index + 1];
    if (value === undefined || value.startsWith("--")) {
      return { type: "error", message: `${flag} 缺少取值\n\n${runHelp()}` };
    }
    if (inline === undefined) index += 1;

    if (flag === "--file") {
      const file = parseFileFlag(value);
      if (typeof file === "string") return { type: "error", message: `${file}\n\n${runHelp()}` };
      if (files.has(file.id)) return { type: "error", message: `上传文件 id 重复：${file.id}` };
      files.set(file.id, file.path);
      continue;
    }
    if (single.has(flag)) return { type: "error", message: `选项重复：${flag}` };
    if (value.length === 0) return { type: "error", message: `${flag} 缺少取值` };
    single.set(flag, value);
  }

  const casePath = single.get("--case");
  if (!casePath) return { type: "error", message: `要指定 --case。\n\n${runHelp()}` };
  const timeout = single.get("--timeout");
  const timeoutMs = timeout === undefined ? undefined : Number(timeout);
  if (timeoutMs !== undefined && (!Number.isInteger(timeoutMs) || timeoutMs < 1)) {
    return { type: "error", message: "--timeout 必须是正整数" };
  }

  return {
    type: "run",
    options: {
      casePath,
      baseURL: single.get("--base-url"),
      ignoreHTTPSErrors,
      dataDir: single.get("--data-dir") ?? ".e2e-aware",
      headless,
      storageState: single.get("--storage-state"),
      timeoutMs,
      files,
    },
  };
}

function parseHelp(rest: readonly string[]): CliCommand {
  const [topic, extra] = rest;
  if (extra !== undefined) return { type: "error", message: `多余的参数：${extra}\n\n${helpText("help")}` };
  if (topic === undefined) return { type: "help", topic: "all" };
  if (isHelpTopic(topic)) return { type: "help", topic };
  return { type: "error", message: `没有这个命令：${topic}\n\n${helpText()}` };
}

function parseUi(rest: readonly string[]): CliCommand {
  const flags = readFlags(rest);
  if (typeof flags === "string") return { type: "error", message: flags };
  const port = flags.get("--port") ? Number(flags.get("--port")) : 4177;
  if (!Number.isInteger(port) || port < 1) return { type: "error", message: "--port 必须是正整数" };
  return { type: "ui", dataDir: flags.get("--data-dir") ?? ".e2e-aware", port };
}

function parseInit(rest: readonly string[]): CliCommand {
  const flags = readFlags(rest);
  if (typeof flags === "string") return { type: "error", message: flags };
  const name = flags.get("--name");
  const baseUrl = flags.get("--base-url");
  const loginMethod = flags.get("--login-method");
  const storageStatePath = flags.get("--storage-state");
  if (!name || !baseUrl || (loginMethod !== "password" && loginMethod !== "storageState")) {
    return { type: "error", message: helpText("init") };
  }
  if (loginMethod === "storageState" && !storageStatePath) {
    return { type: "error", message: "storageState 登录要提供 --storage-state" };
  }
  return {
    type: "init",
    dataDir: flags.get("--data-dir") ?? ".e2e-aware",
    name,
    baseUrl,
    loginMethod,
    ...(storageStatePath ? { storageStatePath } : {}),
  };
}

function parseImport(rest: readonly string[]): CliCommand {
  const flags = readFlags(rest);
  if (typeof flags === "string") return { type: "error", message: flags };
  const docPath = flags.get("--doc");
  if (!docPath) return { type: "error", message: helpText("import") };
  return { type: "import", dataDir: flags.get("--data-dir") ?? ".e2e-aware", docPath };
}

function parseGenerate(rest: readonly string[]): CliCommand {
  const flags = readFlags(rest);
  if (typeof flags === "string") return { type: "error", message: flags };
  return { type: "generate", dataDir: flags.get("--data-dir") ?? ".e2e-aware" };
}

function readFlags(rest: readonly string[]): Map<string, string> | string {
  const flags = new Map<string, string>();
  for (let index = 0; index < rest.length; index += 1) {
    const token = rest[index];
    if (!token?.startsWith("--")) return `多余的参数：${token ?? ""}`;
    const splitAt = token.indexOf("=");
    const flag = splitAt === -1 ? token : token.slice(0, splitAt);
    const inline = splitAt === -1 ? undefined : token.slice(splitAt + 1);
    const value = inline ?? rest[index + 1];
    if (value === undefined || (inline === undefined && value.startsWith("--"))) return `${flag} 缺少取值`;
    if (inline === undefined) index += 1;
    flags.set(flag, value);
  }
  return flags;
}

function isHelpTopic(topic: string): topic is HelpTopic {
  return HELP_TOPICS.has(topic as HelpTopic);
}

function isValueFlag(flag: string): flag is (typeof SINGLE_FLAGS)[number] {
  return (SINGLE_FLAGS as readonly string[]).includes(flag);
}

function parseFileFlag(value: string): { id: string; path: string } | string {
  const splitAt = value.indexOf("=");
  if (splitAt <= 0 || splitAt === value.length - 1) return "--file 的格式是 <id>=<path>";
  return { id: value.slice(0, splitAt), path: value.slice(splitAt + 1) };
}
