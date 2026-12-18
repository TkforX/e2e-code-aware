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

export type HelpTopic = "all" | "run" | "help";

export type CliCommand =
  | { type: "help"; topic: HelpTopic }
  | { type: "run"; options: RunOptions }
  | { type: "error"; message: string };

const SINGLE_FLAGS = ["--case", "--base-url", "--data-dir", "--storage-state", "--timeout"] as const;

const COMMANDS = [
  ["help", "说明命令和参数"],
  ["run", "执行审核通过的用例，用退出码表示成败"],
] as const;

export function helpText(topic: HelpTopic = "all"): string {
  if (topic === "help") {
    return ["e2e-aware help [命令]", "", "说明命令和参数。不写命令时列出全部。", "", "参数", "  命令    只看这一条，目前可以写 run"].join("\n");
  }
  if (topic === "run") return runHelp();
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
  if (command === "ui") return { type: "error", message: `审核页还没接到这条命令。\n\n${helpText()}` };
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
  if (topic === "run" || topic === "help") return { type: "help", topic };
  return { type: "error", message: `没有这个命令：${topic}\n\n${helpText()}` };
}

function isValueFlag(flag: string): flag is (typeof SINGLE_FLAGS)[number] {
  return (SINGLE_FLAGS as readonly string[]).includes(flag);
}

function parseFileFlag(value: string): { id: string; path: string } | string {
  const splitAt = value.indexOf("=");
  if (splitAt <= 0 || splitAt === value.length - 1) return "--file 的格式是 <id>=<path>";
  return { id: value.slice(0, splitAt), path: value.slice(splitAt + 1) };
}
