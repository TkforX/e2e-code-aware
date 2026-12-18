import { cliDir, linkedCli, packageName, runPnpm } from "./global-cli.mjs";

const linked = linkedCli();
if (!linked) {
  console.log("命令 e2e-aware 不在全局命令里。");
  process.exit(0);
}
// 全局包名可能被别的目录占用，路径对不上就停，避免删错。
if (linked !== cliDir) {
  console.error(`全局的 ${packageName} 指向别的目录，没有移除：${linked}`);
  process.exit(1);
}

runPnpm(["remove", "-g", packageName]);
console.log("已移除命令 e2e-aware。");
