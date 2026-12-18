import type { Assertion } from "browser";
import { expect, test } from "vitest";
import {
  appendCandidateCases,
  approveCase,
  createDraftCase,
  deprecateCase,
  openRevision,
  parseTestCase,
  updateDraft,
  type TestCase,
} from "./TestCase.ts";
import type { CodeReference } from "../knowledge/CodeKnowledgeService.ts";
import type { TestStep } from "./TestStep.ts";

const at = () => new Date("2026-01-01T00:00:00.000Z");
const later = () => new Date("2026-02-01T00:00:00.000Z");

const reference: CodeReference = {
  repositoryId: "repo",
  commitSha: "abc",
  filePath: "src/order.ts",
  symbolName: "createOrder",
  startLine: 10,
  endLine: 20,
};

function step(id: string, assertions: Assertion[] = []): TestStep {
  return {
    id,
    description: id,
    action: { type: "click", target: { role: "button", name: "提交" } },
    expectedResult: "页面有结果",
    assertions,
  };
}

function draft(overrides: Partial<Parameters<typeof createDraftCase>[0]> = {}): TestCase {
  return createDraftCase(
    {
      id: "case-1",
      projectId: "proj-1",
      name: "创建订单",
      description: "",
      origin: "document",
      sourceDocumentIds: ["doc-1"],
      steps: [step("open")],
      ...overrides,
    },
    at,
  );
}

test("草稿记录来源，审核通过不升版本", () => {
  const original = draft();
  const before = structuredClone(original);
  const approved = approveCase(original, later);

  expect(original).toEqual(before);
  expect(approved.status).toBe("approved");
  expect(approved.version).toBe(1);
  expect(approved.updatedAt).toBe("2026-02-01T00:00:00.000Z");
  expect(approved.createdAt).toBe(original.createdAt);
});

test("已通过的用例改动会变成下一版草稿", () => {
  const approved = approveCase(draft(), at);
  const revised = openRevision(approved, { name: "创建订单（改）" }, later);

  expect(approved.status).toBe("approved");
  expect(approved.name).toBe("创建订单");
  expect(revised).toMatchObject({ status: "draft", version: 2, name: "创建订单（改）", origin: "document" });
  expect(() => updateDraft(approved, { name: "直接改" })).toThrow("只有草稿可以修改，已通过的用例要新开版本");
  expect(() => approveCase(approved)).toThrow("只有草稿可以通过审核");
  expect(() => openRevision(revised, { name: "还没过审" })).toThrow("只有已通过的用例需要新开版本");
});

test("废弃后不能再审，也不能重复废弃", () => {
  const deprecated = deprecateCase(draft(), later);
  expect(deprecated.status).toBe("deprecated");
  expect(() => approveCase(deprecated)).toThrow("只有草稿可以通过审核");
  expect(() => deprecateCase(deprecated)).toThrow("用例已经废弃");
});

test("文档用例和源码用例各自要带上来源", () => {
  expect(() => draft({ sourceDocumentIds: [] })).toThrow("文档用例要带上 sourceDocumentIds");
  expect(() => draft({ origin: "code", sourceDocumentIds: [], codeReferences: [] })).toThrow(
    "源码用例要带上 codeReferences",
  );
  const suggested = draft({ origin: "suggested", sourceDocumentIds: [], codeReferences: [] });
  expect(suggested.origin).toBe("suggested");
});

test("拒绝脚本动作、重复步骤和本机上传路径", () => {
  const parsed = parseTestCase({ ...draft(), steps: [{ ...step("a"), action: { type: "evaluate", code: "1" } }] });
  expect(parsed.ok).toBe(false);

  expect(() => draft({ steps: [step("a"), step("a")] })).toThrow("步骤 id 重复：a");
  expect(() =>
    draft({
      steps: [
        {
          ...step("up"),
          action: { type: "upload", target: { css: "input" }, fileId: "/tmp/a.png" },
        },
      ],
    }),
  ).toThrow("上传步骤写 fileId，不写本机路径");
});

test("多余字段不会被静默丢掉", () => {
  const parsed = parseTestCase({ ...draft(), extra: true });
  expect(parsed.ok).toBe(false);
});

test("源码轮次只追加候选，不改已有用例", () => {
  const documentCase = approveCase(draft(), at);
  const codeCase = draft({
    id: "case-code",
    origin: "code",
    sourceDocumentIds: [],
    codeReferences: [reference],
  });
  const suggested = draft({ id: "case-suggested", origin: "suggested", sourceDocumentIds: [] });
  const merged = appendCandidateCases([documentCase], [codeCase, suggested]);

  expect(merged[0]).toBe(documentCase);
  expect(merged.map((item) => item.id)).toEqual(["case-1", "case-code", "case-suggested"]);
  expect(() => appendCandidateCases([documentCase], [draft()])).toThrow("这一轮只能追加 code 或 suggested 用例");
  expect(() => appendCandidateCases([documentCase], [approveCase(codeCase)])).toThrow("候选用例必须是草稿");
  expect(() => appendCandidateCases([documentCase], [draft({ id: "case-1", origin: "suggested", sourceDocumentIds: [] })])).toThrow(
    "用例 id 已存在：case-1",
  );
});
