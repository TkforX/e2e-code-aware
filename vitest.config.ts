import { readFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vitest/config";

/** Vitest 走 Vite，不会用 Node 的 module hook。这里把 .sql 编成默认导出的文本。 */
function sqlModules(): Plugin {
  return {
    name: "sql-modules",
    enforce: "pre",
    load(id) {
      const filePath = id.split("?")[0];
      if (!filePath?.endsWith(".sql")) return;
      return `export default ${JSON.stringify(readFileSync(filePath, "utf8"))};`;
    },
  };
}

export default defineConfig({
  plugins: [sqlModules()],
  test: {
    include: ["packages/**/*.{test,spec}.ts", "apps/**/*.{test,spec}.ts"],
    passWithNoTests: true,
  },
});
