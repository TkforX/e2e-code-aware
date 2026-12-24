import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

/** Node 不能直接 import .sql。先挂上这个 hook，后面的模块才能把 SQL 文件当成默认导出的文本。 */
registerHooks({
  load(url, context, nextLoad) {
    if (!isSqlModule(url)) return nextLoad(url, context);
    const source = readFileSync(fileURLToPath(url), "utf8");
    return {
      format: "module",
      shortCircuit: true,
      source: `export default ${JSON.stringify(source)};`,
    };
  },
});

function isSqlModule(url: string): boolean {
  if (!url.startsWith("file:")) return false;
  return new URL(url).pathname.endsWith(".sql");
}
