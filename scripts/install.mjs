import { chmodSync } from "node:fs";
import { resolve } from "node:path";
import { cliDir, linkedCli, packageName, runPnpm } from "./global-cli.mjs";

chmodSync(resolve(cliDir, "bin.ts"), 0o755);

const linked = linkedCli();
if (linked === cliDir) {
  console.log("命令 e2e-aware 已经注册过了。");
  process.exit(0);
}
if (linked) {
  console.error(`全局已有 ${packageName}，但不是这个仓库：${linked}`);
  process.exit(1);
}

runPnpm(["link", "--global"]);
console.log("已注册命令 e2e-aware。在任意目录执行 e2e-aware help 即可。");
