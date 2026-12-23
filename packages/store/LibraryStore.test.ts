import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { openLibrary } from "./LibraryStore.ts";

const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

test("文档内容变了版本加一，没变就保持原版本", () => {
  const dir = mkdtempSync(join(tmpdir(), "e2e-library-"));
  dirs.push(dir);
  const library = openLibrary(join(dir, "e2e.sqlite"));
  const first = library.saveDocument(
    {
      id: "manual",
      projectId: "local",
      name: "手册",
      storagePath: "documents/manual.md",
      version: 1,
      contentHash: "aaa",
      createdAt: "2026-12-21T00:00:00.000Z",
    },
    [{ documentId: "manual", position: 0, heading: "登录", text: "打开登录页", start: 0, end: 5 }],
  );
  const same = library.saveDocument({ ...first, contentHash: "aaa" }, []);
  const changed = library.saveDocument(
    { ...first, contentHash: "bbb" },
    [{ documentId: "manual", position: 0, heading: "登录", text: "打开登录页。", start: 0, end: 6 }],
  );

  expect(first.version).toBe(1);
  expect(same.version).toBe(1);
  expect(changed.version).toBe(2);
  expect(library.listSlices("manual", 2)[0]?.text).toBe("打开登录页。");
  library.close();
});
