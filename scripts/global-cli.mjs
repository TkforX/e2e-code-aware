import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const packageName = "e2e-aware-cli";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export const cliDir = resolve(root, "apps/cli");

export function linkedCli() {
  const result = spawnSync("pnpm", ["list", "-g", "--depth", "0", "--json"], {
    encoding: "utf8",
  });
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || "").trim();
    throw new Error(detail || "读取全局包失败");
  }
  const projects = JSON.parse(result.stdout || "[]");
  const dependency = projects[0]?.dependencies?.[packageName];
  if (!dependency) return null;
  return dependency.path ?? "";
}

export function runPnpm(args) {
  const result = spawnSync("pnpm", args, { cwd: cliDir, stdio: "inherit" });
  if (result.error) throw result.error;
  if ((result.status ?? 1) !== 0) process.exit(result.status ?? 1);
}
