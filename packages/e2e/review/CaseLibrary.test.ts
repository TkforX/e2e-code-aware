import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { addCaseFile, approveCaseFile, deleteCaseFile, readCaseFile, updateCaseFile } from "./CaseLibrary.ts";

const dirs: string[] = [];

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

test("草稿能改、能通过；通过后再改会变成下一版草稿", async () => {
  const dir = await mkdtemp(join(tmpdir(), "e2e-review-"));
  dirs.push(dir);
  await addCaseFile(dir, {
    id: "login",
    projectId: "local",
    name: "登录",
    origin: "document",
    sourceDocumentIds: ["manual"],
    steps: [
      {
        id: "open",
        description: "打开",
        action: { type: "navigate", url: "/login.html" },
        expectedResult: "看到登录",
        assertions: [],
      },
    ],
  });
  await updateCaseFile(dir, "login", { name: "账号登录" });
  const approved = await approveCaseFile(dir, "login");
  expect(approved).toMatchObject({ status: "approved", version: 1, name: "账号登录" });

  const revised = await updateCaseFile(dir, "login", { name: "账号登录（改）" });
  expect(revised).toMatchObject({ status: "draft", version: 2 });
  expect((await readCaseFile(join(dir, "login.json"))).status).toBe("draft");
});

test("删除草稿会去掉文件，删除已通过的用例只标废弃", async () => {
  const dir = await mkdtemp(join(tmpdir(), "e2e-review-"));
  dirs.push(dir);
  const input = {
    id: "login",
    projectId: "local",
    name: "登录",
    origin: "document" as const,
    sourceDocumentIds: ["manual"],
    steps: [
      {
        id: "open",
        description: "打开",
        action: { type: "navigate" as const, url: "/login.html" },
        expectedResult: "看到登录",
        assertions: [],
      },
    ],
  };
  await addCaseFile(dir, input);
  expect(await deleteCaseFile(dir, "login")).toBeUndefined();

  await addCaseFile(dir, input);
  await approveCaseFile(dir, "login");
  const deprecated = await deleteCaseFile(dir, "login");
  expect(deprecated?.status).toBe("deprecated");
});
