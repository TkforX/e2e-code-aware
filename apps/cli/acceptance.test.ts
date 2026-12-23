import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { approveCase, createCaseGenerator } from "e2e";
import { sliceMarkdown } from "document";
import { afterEach, expect, test } from "vitest";
import { writeCaseFile } from "e2e";

const dirs: string[] = [];

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

test("手册切片能生成带段落位置的草稿", async () => {
  const markdown = await readFile(new URL("../../mock/manual.md", import.meta.url), "utf8");
  const slices = sliceMarkdown("manual", markdown);
  expect(slices.length).toBeGreaterThan(1);
  const generator = createCaseGenerator({
    async draft(input) {
      return [
        {
          id: "login",
          name: "登录",
          documentId: input.sources[0]?.documentId ?? "manual",
          sourceSlices: [{ start: input.sources[0]?.start ?? 0, end: input.sources[0]?.end ?? 1 }],
          steps: [
            {
              id: "open",
              description: "打开登录页",
              action: { type: "navigate", url: "/login.html" },
              expectedResult: "看到登录表单",
              assertions: [{ type: "visible", target: { label: "账号" } }],
            },
          ],
        },
      ];
    },
  });
  const drafts = await generator.generate({
    projectId: "local",
    sources: slices.map((slice) => ({
      documentId: slice.documentId,
      excerpt: slice.text,
      heading: slice.heading,
      start: slice.start,
      end: slice.end,
    })),
  });
  const approved = approveCase(drafts[0]!);
  const dir = await mkdtemp(join(tmpdir(), "e2e-accept-"));
  dirs.push(dir);
  await writeCaseFile(dir, approved);
  expect(approved.version).toBe(1);
  expect(approved.sourceSlices).toEqual([
    {
      documentId: "manual",
      heading: slices[0]?.heading ?? "",
      start: slices[0]?.start ?? 0,
      end: slices[0]?.end ?? 0,
    },
  ]);
});
