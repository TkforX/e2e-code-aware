import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { readProject, writeProject } from "./project.ts";

const dirs: string[] = [];

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

test("项目配置写进去再读出来", async () => {
  const dir = await mkdtemp(join(tmpdir(), "e2e-project-"));
  dirs.push(dir);
  await writeProject(dir, {
    id: "local",
    name: "北辰订单台",
    baseUrl: "http://127.0.0.1:4173",
    loginMethod: "password",
  });
  await expect(readProject(dir)).resolves.toMatchObject({ name: "北辰订单台", loginMethod: "password" });
});
