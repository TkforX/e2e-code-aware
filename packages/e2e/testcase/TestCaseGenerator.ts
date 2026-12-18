import { z } from "zod";
import { issueText } from "../issue.ts";
import { parseTestCase, type TestCase } from "./TestCase.ts";

export const documentExcerptSchema = z.strictObject({
  documentId: z.string().min(1, "documentId 不能为空"),
  excerpt: z.string().min(1, "文档片段不能为空"),
});

export const generateCasesInputSchema = z.strictObject({
  projectId: z.string().min(1, "projectId 不能为空"),
  sources: z.array(documentExcerptSchema).min(1, "至少要有一段文档"),
});

export type DocumentExcerpt = z.infer<typeof documentExcerptSchema>;
export type GenerateCasesInput = z.infer<typeof generateCasesInputSchema>;

/**
 * Agent 解析测试需求并起草用例的入口。阶段 2 才接模型和文档解析。
 * 实现返回前要过 assertGeneratedDrafts：只能是草稿，来源是 document，文档 id 必须来自这次输入。
 */
export interface TestCaseGenerator {
  generate(input: GenerateCasesInput): Promise<readonly TestCase[]>;
}

export function assertGeneratedDrafts(cases: readonly TestCase[], input: GenerateCasesInput): void {
  const parsedInput = generateCasesInputSchema.safeParse(input);
  if (!parsedInput.success) throw new Error(issueText(parsedInput.error));
  const known = new Set(parsedInput.data.sources.map((source) => source.documentId));
  for (const testCase of cases) {
    const parsed = parseTestCase(testCase);
    if (!parsed.ok) throw new Error(parsed.error);
    if (parsed.data.projectId !== parsedInput.data.projectId) {
      throw new Error("生成结果的 projectId 必须和输入一致");
    }
    if (parsed.data.status !== "draft") throw new Error("生成结果必须是草稿");
    if (parsed.data.origin !== "document") throw new Error("文档生成只能产出 document 用例");
    for (const documentId of parsed.data.sourceDocumentIds) {
      if (!known.has(documentId)) throw new Error(`文档 id 不在这次输入里：${documentId}`);
    }
  }
}
