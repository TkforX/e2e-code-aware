import { expect, test } from "vitest";
import { helpText, parseArgs } from "./args.ts";

test("help 说明全部命令，也可以只看一条", () => {
  expect(parseArgs(["help"])).toEqual({ type: "help", topic: "all" });
  expect(parseArgs(["help", "run"])).toEqual({ type: "help", topic: "run" });
  expect(parseArgs(["run", "--help"])).toEqual({ type: "help", topic: "run" });
  expect(helpText()).toContain("help");
  expect(helpText()).toContain("run");
  expect(helpText("run")).toContain("--case");
  expect(helpText("run")).toContain("--base-url");
  expect(helpText("run")).toContain("--ignore-https-errors");
  expect(helpText("run")).not.toContain("e2e-aware <命令>");
  expect(errorOf(["help", "run", "extra"])).toContain("多余的参数：extra");
  expect(errorOf(["help", "nope"])).toContain("没有这个命令：nope");
});

test("没有命令或未知命令会带上说明", () => {
  expect(errorOf([])).toContain("要指定命令");
  expect(errorOf([])).toContain("e2e-aware run");
  expect(parseArgs(["ui"])).toMatchObject({ type: "ui", port: 4177 });
  expect(errorOf(["nope"])).toContain("没有这个命令：nope");
});

test("run 收下用例、地址、证书开关、超时和上传文件", () => {
  const command = parseArgs([
    "run",
    "--case",
    "cases/login.json",
    "--base-url",
    "http://127.0.0.1:3000",
    "--ignore-https-errors",
    "--data-dir=out",
    "--timeout",
    "15000",
    "--storage-state",
    "state.json",
    "--file",
    "invoice=./invoice.pdf",
    "--file=note=./note.txt",
    "--headed",
  ]);
  expect(command).toMatchObject({
    type: "run",
    options: {
      casePath: "cases/login.json",
      baseURL: "http://127.0.0.1:3000",
      ignoreHTTPSErrors: true,
      dataDir: "out",
      headless: false,
      storageState: "state.json",
      timeoutMs: 15000,
    },
  });
  if (command.type !== "run") return;
  expect(command.options.files.get("invoice")).toBe("./invoice.pdf");
  expect(command.options.files.get("note")).toBe("./note.txt");
});

test("init 在 storageState 登录时要带上状态文件", () => {
  expect(
    parseArgs([
      "init",
      "--name",
      "北辰订单台",
      "--base-url",
      "http://127.0.0.1:4173",
      "--login-method",
      "storageState",
      "--storage-state",
      "state.json",
    ]),
  ).toMatchObject({ type: "init", loginMethod: "storageState", storageStatePath: "state.json" });
  expect(errorOf(["init", "--name", "北辰", "--base-url", "http://127.0.0.1:4173", "--login-method", "storageState"])).toContain(
    "--storage-state",
  );
});

test("缺用例、重复选项和坏的上传参数会拒绝", () => {
  expect(errorOf(["run"])).toContain("要指定 --case");
  expect(errorOf(["run", "--case", "a.json", "--case", "b.json"])).toContain("选项重复：--case");
  expect(errorOf(["run", "--case", "a.json", "--timeout", "0"])).toContain("--timeout 必须是正整数");
  expect(errorOf(["run", "--case", "a.json", "--file", "invoice"])).toContain("--file 的格式是");
  expect(errorOf(["run", "--case", "a.json", "--file", "a=1", "--file", "a=2"])).toContain("上传文件 id 重复：a");
  expect(errorOf(["run", "extra", "--case", "a.json"])).toContain("多余的参数：extra");
  expect(errorOf(["run", "--nope"])).toContain("没有这个选项：--nope");
});

function errorOf(argv: readonly string[]): string {
  const command = parseArgs(argv);
  if (command.type !== "error") throw new Error("这里应该是参数错误");
  return command.message;
}
