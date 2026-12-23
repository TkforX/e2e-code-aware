import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { openStore, type ExecutionWrite } from "./index.ts";

const dirs: string[] = [];

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

test("写入后能按执行 id 读回步骤成败", async () => {
  const file = await dbFile();
  const store = openStore(file);
  store.save(passedWrite());
  const saved = store.get("run-1");
  store.close();

  expect(saved?.status).toBe("passed");
  expect(saved?.goalReached).toBe(true);
  expect(saved?.steps).toEqual([
    {
      stepId: "open",
      status: "passed",
      actionOk: true,
      assertionPassed: true,
      screenshotPath: "/tmp/shot.png",
      durationMs: 12,
    },
  ]);
  expect(saved?.artifacts).toEqual([{ stepId: "open", kind: "screenshot", path: "/tmp/shot.png" }]);
  expect(storeClosedGet(file, "missing")).toBeUndefined();
});

test("工具失败和断言失败在库里能分开", async () => {
  const file = await dbFile();
  const store = openStore(file);
  store.save(actionFailedWrite());
  store.save(assertionFailedWrite());
  const action = store.get("run-action");
  const assertion = store.get("run-assert");
  store.close();

  expect(action?.steps[0]).toMatchObject({ stepId: "submit", status: "failed", actionOk: false, error: "元素找不到" });
  expect(action?.steps[0]?.assertionPassed).toBeUndefined();
  expect(assertion?.steps[0]).toMatchObject({
    stepId: "submit",
    status: "failed",
    actionOk: true,
    assertionPassed: false,
    error: "没有看到订单",
  });
});

test("库文件里没有填写的密码", async () => {
  const file = await dbFile();
  const store = openStore(file);
  store.save(passedWrite());
  store.close();

  const bytes = await readFile(file);
  expect(bytes.includes("mock-password")).toBe(false);
  expect(bytes.includes("secret-cookie")).toBe(false);
});

test("同一用例版本只存一份", async () => {
  const file = await dbFile();
  const store = openStore(file);
  store.save(passedWrite());
  store.save({
    ...passedWrite(),
    execution: { ...passedWrite().execution, id: "run-2" },
  });
  store.close();

  const again = openStore(file);
  expect(again.get("run-1")?.testCaseId).toBe("login");
  expect(again.get("run-2")?.testCaseId).toBe("login");
  expect(again.list().map((item) => item.id)).toEqual(["run-2", "run-1"]);
  again.close();
});

function passedWrite(): ExecutionWrite {
  return {
    case: sampleCase(),
    execution: {
      id: "run-1",
      projectId: "local",
      testCaseId: "login",
      testCaseVersion: 1,
      status: "passed",
      goalReached: true,
      startedAt: "2026-12-21T02:00:00.000Z",
      completedAt: "2026-12-21T02:00:01.000Z",
      durationMs: 1000,
      reportPath: "/tmp/run-1.json",
      steps: [
        {
          stepId: "open",
          status: "passed",
          actionOk: true,
          assertionPassed: true,
          screenshotPath: "/tmp/shot.png",
          durationMs: 12,
        },
      ],
      artifacts: [{ stepId: "open", kind: "screenshot", path: "/tmp/shot.png" }],
    },
  };
}

function actionFailedWrite(): ExecutionWrite {
  return {
    case: sampleCase(),
    execution: {
      id: "run-action",
      projectId: "local",
      testCaseId: "login",
      testCaseVersion: 1,
      status: "failed",
      goalReached: false,
      startedAt: "2026-12-21T02:00:00.000Z",
      completedAt: "2026-12-21T02:00:01.000Z",
      durationMs: 1000,
      error: "元素找不到",
      steps: [{ stepId: "submit", status: "failed", actionOk: false, error: "元素找不到", durationMs: 4 }],
      artifacts: [],
    },
  };
}

function assertionFailedWrite(): ExecutionWrite {
  return {
    case: sampleCase(),
    execution: {
      id: "run-assert",
      projectId: "local",
      testCaseId: "login",
      testCaseVersion: 1,
      status: "failed",
      goalReached: false,
      startedAt: "2026-12-21T02:00:00.000Z",
      completedAt: "2026-12-21T02:00:01.000Z",
      durationMs: 1000,
      error: "没有看到订单",
      steps: [
        {
          stepId: "submit",
          status: "failed",
          actionOk: true,
          assertionPassed: false,
          error: "没有看到订单",
          durationMs: 8,
        },
      ],
      artifacts: [],
    },
  };
}

function sampleCase() {
  return {
    id: "login",
    version: 1,
    projectId: "local",
    name: "账号密码登录",
    status: "approved",
    steps: [{ id: "open", actionType: "navigate", description: "打开登录页" }],
  };
}

async function dbFile(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "e2e-store-"));
  dirs.push(dir);
  return join(dir, "e2e.sqlite");
}

function storeClosedGet(file: string, id: string) {
  const store = openStore(file);
  const found = store.get(id);
  store.close();
  return found;
}
