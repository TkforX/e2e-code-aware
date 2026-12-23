import type { Server } from "node:http";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer, type ViteDevServer } from "vite";

export type { ViteDevServer };

const uiRoot = resolve(dirname(fileURLToPath(import.meta.url)));

/** 审核页跟 CLI 共用一个端口。Vite 只在进程里转换 Vue 源码，不写 dist。 */
export async function createUiApp(httpServer: Server): Promise<ViteDevServer> {
  return createServer({
    configFile: resolve(uiRoot, "vite.config.ts"),
    root: uiRoot,
    appType: "spa",
    server: {
      middlewareMode: true,
      ws: { server: httpServer },
    },
  });
}
