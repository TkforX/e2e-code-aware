import { expect, test } from "vitest";
import { approveCase, createDraftCase, type TestCase } from "./TestCase.ts";
import { assertGeneratedDrafts, createCaseGenerator, type GenerateCasesInput } from "./TestCaseGenerator.ts";

const input: GenerateCasesInput = {
  projectId: "proj-1",
  sources: [{ documentId: "doc-1", excerpt: "点击提交订单" }],
};

function draft(overrides: Partial<Parameters<typeof createDraftCase>[0]> = {}): TestCase {
  return createDraftCase({
    id: "case-1",
    projectId: "proj-1",
    name: "创建订单",
    origin: "document",
    sourceDocumentIds: ["doc-1"],
    steps: [
      {
        id: "submit",
        description: "提交",
        action: { type: "click", target: { role: "button", name: "提交" } },
        expectedResult: "出现订单号",
        assertions: [],
      },
    ],
    ...overrides,
  });
}

test("假模型生成的草稿带上文档段落", async () => {
  const generator = createCaseGenerator({
    async draft() {
      return [
        {
          id: "login",
          name: "登录",
          documentId: "doc-1",
          steps: [
            {
              id: "submit",
              description: "提交",
              action: { type: "click", target: { role: "button", name: "提交" } },
              expectedResult: "出现订单号",
              assertions: [],
            },
          ],
        },
      ];
    },
  });
  const cases = await generator.generate({
    projectId: "proj-1",
    sources: [{ documentId: "doc-1", excerpt: "点击提交订单", heading: "订单", start: 4, end: 10 }],
  });
  expect(cases[0]).toMatchObject({
    status: "draft",
    origin: "document",
    sourceSlices: [{ documentId: "doc-1", heading: "订单", start: 4, end: 10 }],
  });
});

test("文档生成的结果必须是这次输入里的草稿", () => {
  expect(() => assertGeneratedDrafts([], input)).not.toThrow();
  expect(() => assertGeneratedDrafts([draft()], input)).not.toThrow();
  expect(() => assertGeneratedDrafts([], { projectId: "proj-1", sources: [] })).toThrow("至少要有一段文档");
  expect(() => assertGeneratedDrafts([approveCase(draft())], input)).toThrow("生成结果必须是草稿");
  expect(() =>
    assertGeneratedDrafts(
      [
        draft({
          origin: "code",
          sourceDocumentIds: [],
          codeReferences: [{ repositoryId: "repo", commitSha: "abc", filePath: "src/order.ts", symbolName: "create" }],
        }),
      ],
      input,
    ),
  ).toThrow("文档生成只能产出 document 用例");
  expect(() => assertGeneratedDrafts([draft({ sourceDocumentIds: ["other"] })], input)).toThrow(
    "文档 id 不在这次输入里：other",
  );
  expect(() => assertGeneratedDrafts([draft({ projectId: "other" })], input)).toThrow(
    "生成结果的 projectId 必须和输入一致",
  );
});
