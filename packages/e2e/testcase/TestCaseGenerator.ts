import { z } from "zod";
import { issueText } from "../issue.ts";
import { createDraftCase, parseTestCase, type SourceSlice, type TestCase } from "./TestCase.ts";
import type { TestStep } from "./TestStep.ts";

export const documentExcerptSchema = z.strictObject({
  documentId: z.string().min(1, "documentId 不能为空"),
  excerpt: z.string().min(1, "文档片段不能为空"),
  heading: z.string().optional(),
  start: z.number().int().nonnegative().optional(),
  end: z.number().int().nonnegative().optional(),
});

export const generateCasesInputSchema = z.strictObject({
  projectId: z.string().min(1, "projectId 不能为空"),
  sources: z.array(documentExcerptSchema).min(1, "至少要有一段文档"),
});

export type DocumentExcerpt = z.infer<typeof documentExcerptSchema>;
export type GenerateCasesInput = z.infer<typeof generateCasesInputSchema>;

export const modelSourceSliceSchema = z.strictObject({
  start: z.number().int().nonnegative(),
  end: z.number().int().nonnegative(),
  heading: z.string().optional(),
});

/** 模型只起草这些字段。状态和来源由生成器补上。段落必须来自这次输入。 */
export interface ModelDraft {
  id: string;
  name: string;
  description?: string;
  documentId: string;
  sourceSlices: Array<z.infer<typeof modelSourceSliceSchema>>;
  steps: TestStep[];
}

export interface CaseDraftModel {
  draft(input: GenerateCasesInput): Promise<readonly ModelDraft[]>;
}

export interface TestCaseGenerator {
  generate(input: GenerateCasesInput): Promise<readonly TestCase[]>;
}

export function createCaseGenerator(model: CaseDraftModel): TestCaseGenerator {
  return {
    async generate(input) {
      const parsedInput = generateCasesInputSchema.safeParse(input);
      if (!parsedInput.success) throw new Error(issueText(parsedInput.error));
      const drafts = await model.draft(parsedInput.data);
      const cases = drafts.map((draft) => toDraftCase(parsedInput.data, draft));
      assertGeneratedDrafts(cases, parsedInput.data);
      return cases;
    },
  };
}

function toDraftCase(input: GenerateCasesInput, draft: ModelDraft): TestCase {
  return createDraftCase({
    id: draft.id,
    projectId: input.projectId,
    name: draft.name,
    description: draft.description,
    origin: "document",
    sourceDocumentIds: [draft.documentId],
    sourceSlices: matchSlices(input, draft),
    steps: draft.steps,
  });
}

function matchSlices(input: GenerateCasesInput, draft: ModelDraft): SourceSlice[] {
  if (!draft.sourceSlices?.length) throw new Error(`用例 ${draft.id} 要带上对应段落`);
  return draft.sourceSlices.map((slice) => {
    const source = input.sources.find(
      (item) => item.documentId === draft.documentId && item.start === slice.start && item.end === slice.end,
    );
    if (!source) throw new Error(`段落不在这次输入里：${slice.start}-${slice.end}`);
    return {
      documentId: draft.documentId,
      heading: source.heading ?? slice.heading ?? "",
      start: slice.start,
      end: slice.end,
    };
  });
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
    if (parsed.data.sourceSlices.length === 0) throw new Error(`用例 ${parsed.data.id} 要带上对应段落`);
    for (const slice of parsed.data.sourceSlices) {
      const found = parsedInput.data.sources.some(
        (source) => source.documentId === slice.documentId && source.start === slice.start && source.end === slice.end,
      );
      if (!found) throw new Error(`段落不在这次输入里：${slice.start}-${slice.end}`);
    }
  }
}
