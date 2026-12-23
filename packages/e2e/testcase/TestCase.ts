import type { Assertion } from "browser";
import { assertionSchema } from "browser";
import { z } from "zod";
import { issueText } from "../issue.ts";
import { codeReferenceSchema, type CodeReference } from "../knowledge/CodeKnowledgeService.ts";
import { testStepSchema, type TestStep } from "./TestStep.ts";

export const testCaseOrigins = ["document", "code", "suggested"] as const;
export const testCaseStatuses = ["draft", "approved", "deprecated"] as const;

export const preconditionSchema = z.strictObject({
  id: z.string().min(1, "前置条件 id 不能为空"),
  description: z.string().min(1, "前置条件要有说明"),
});

export const sourceSliceSchema = z.strictObject({
  documentId: z.string().min(1),
  heading: z.string(),
  start: z.number().int().nonnegative(),
  end: z.number().int().nonnegative(),
});

export const testDataRequirementSchema = z.strictObject({
  id: z.string().min(1, "测试数据 id 不能为空"),
  name: z.string().min(1, "测试数据要有名称"),
  description: z.string().min(1, "测试数据要有说明"),
  /** 环境变量或本地 secret 的键。值不进用例。 */
  secretKey: z.string().min(1).optional(),
});

export const testCaseSchema = z
  .strictObject({
    id: z.string().min(1, "id 不能为空"),
    projectId: z.string().min(1, "projectId 不能为空"),
    name: z.string().min(1, "名称不能为空"),
    description: z.string(),
    status: z.enum(testCaseStatuses),
    version: z.number().int().positive("版本必须是正整数"),
    origin: z.enum(testCaseOrigins),
    sourceDocumentIds: z.array(z.string().min(1)),
    /** 审核时用来跳回手册里的段落。旧用例可以没有这项。 */
    sourceSlices: z.array(sourceSliceSchema).default([]),
    codeReferences: z.array(codeReferenceSchema),
    preconditions: z.array(preconditionSchema),
    testDataRequirements: z.array(testDataRequirementSchema),
    steps: z.array(testStepSchema).min(1, "用例至少要有一步"),
    assertions: z.array(assertionSchema),
    createdAt: z.iso.datetime("时间格式不正确"),
    updatedAt: z.iso.datetime("时间格式不正确"),
  })
  .superRefine((value, context) => {
    // 三种来源分开存。文档用例要能点回原文，源码用例要能打开文件。
    if (value.origin === "document" && value.sourceDocumentIds.length === 0) {
      context.addIssue("文档用例要带上 sourceDocumentIds");
    }
    if (value.origin === "code" && value.codeReferences.length === 0) {
      context.addIssue("源码用例要带上 codeReferences");
    }
    const seen = new Set<string>();
    for (const step of value.steps) {
      if (seen.has(step.id)) context.addIssue(`步骤 id 重复：${step.id}`);
      seen.add(step.id);
    }
  });

export type TestCase = z.infer<typeof testCaseSchema>;
export type TestCaseOrigin = TestCase["origin"];
export type TestCaseStatus = TestCase["status"];
export type Precondition = z.infer<typeof preconditionSchema>;
export type TestDataRequirement = z.infer<typeof testDataRequirementSchema>;
export type SourceSlice = z.infer<typeof sourceSliceSchema>;

export interface DraftCaseInput {
  id: string;
  projectId: string;
  name: string;
  description?: string;
  origin: TestCaseOrigin;
  sourceDocumentIds?: readonly string[];
  sourceSlices?: readonly SourceSlice[];
  codeReferences?: readonly CodeReference[];
  preconditions?: readonly Precondition[];
  testDataRequirements?: readonly TestDataRequirement[];
  steps: readonly TestStep[];
  assertions?: readonly Assertion[];
  version?: number;
}

export interface TestCaseRevision {
  name?: string;
  description?: string;
  sourceDocumentIds?: readonly string[];
  sourceSlices?: readonly SourceSlice[];
  codeReferences?: readonly CodeReference[];
  preconditions?: readonly Precondition[];
  testDataRequirements?: readonly TestDataRequirement[];
  steps?: readonly TestStep[];
  assertions?: readonly Assertion[];
}

export type ParseResult<T> = { ok: true; data: T } | { ok: false; error: string };

export function parseTestCase(input: unknown): ParseResult<TestCase> {
  const parsed = testCaseSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: issueText(parsed.error) };
  return { ok: true, data: structuredClone(parsed.data) };
}

export function createDraftCase(input: DraftCaseInput, now?: () => Date): TestCase {
  const at = timestamp(now);
  return readCase({
    id: input.id,
    projectId: input.projectId,
    name: input.name,
    description: input.description ?? "",
    status: "draft",
    version: input.version ?? 1,
    origin: input.origin,
    sourceDocumentIds: [...(input.sourceDocumentIds ?? [])],
    sourceSlices: [...(input.sourceSlices ?? [])],
    codeReferences: [...(input.codeReferences ?? [])],
    preconditions: [...(input.preconditions ?? [])],
    testDataRequirements: [...(input.testDataRequirements ?? [])],
    steps: [...input.steps],
    assertions: [...(input.assertions ?? [])],
    createdAt: at,
    updatedAt: at,
  });
}

export function approveCase(testCase: TestCase, now?: () => Date): TestCase {
  const current = readCase(testCase);
  if (current.status !== "draft") throw new Error("只有草稿可以通过审核");
  return apply(current, {}, { status: "approved", version: current.version, now });
}

/** 草稿可以原地改，版本不变。已通过的用例要走 openRevision。 */
export function updateDraft(testCase: TestCase, patch: TestCaseRevision, now?: () => Date): TestCase {
  const current = readCase(testCase);
  if (current.status !== "draft") throw new Error("只有草稿可以修改，已通过的用例要新开版本");
  return apply(current, patch, { status: "draft", version: current.version, now });
}

/** 已通过的版本在执行期间不能改。改动做成下一版草稿，再审一次。 */
export function openRevision(testCase: TestCase, patch: TestCaseRevision, now?: () => Date): TestCase {
  const current = readCase(testCase);
  if (current.status !== "approved") throw new Error("只有已通过的用例需要新开版本");
  return apply(current, patch, { status: "draft", version: current.version + 1, now });
}

export function deprecateCase(testCase: TestCase, now?: () => Date): TestCase {
  const current = readCase(testCase);
  if (current.status === "deprecated") throw new Error("用例已经废弃");
  return apply(current, {}, { status: "deprecated", version: current.version, now });
}

/**
 * 源码那一轮只追加候选。
 * 已经在列表里的用例，包括审核过的 document 用例，保持原样。
 */
export function appendCandidateCases(existing: readonly TestCase[], candidates: readonly TestCase[]): TestCase[] {
  const ids = new Set(existing.map((item) => item.id));
  const appended: TestCase[] = [];
  for (const candidate of candidates) {
    const parsed = readCase(candidate);
    if (parsed.origin !== "code" && parsed.origin !== "suggested") {
      throw new Error("这一轮只能追加 code 或 suggested 用例");
    }
    if (parsed.status !== "draft") throw new Error("候选用例必须是草稿");
    if (ids.has(parsed.id)) throw new Error(`用例 id 已存在：${parsed.id}`);
    ids.add(parsed.id);
    appended.push(parsed);
  }
  return [...existing, ...appended];
}

function apply(
  testCase: TestCase,
  patch: TestCaseRevision,
  change: { status: TestCaseStatus; version: number; now?: () => Date },
): TestCase {
  return readCase({
    id: testCase.id,
    projectId: testCase.projectId,
    name: patch.name ?? testCase.name,
    description: patch.description ?? testCase.description,
    status: change.status,
    version: change.version,
    origin: testCase.origin,
    sourceDocumentIds: [...(patch.sourceDocumentIds ?? testCase.sourceDocumentIds)],
    sourceSlices: [...(patch.sourceSlices ?? testCase.sourceSlices)],
    codeReferences: [...(patch.codeReferences ?? testCase.codeReferences)],
    preconditions: [...(patch.preconditions ?? testCase.preconditions)],
    testDataRequirements: [...(patch.testDataRequirements ?? testCase.testDataRequirements)],
    steps: [...(patch.steps ?? testCase.steps)],
    assertions: [...(patch.assertions ?? testCase.assertions)],
    createdAt: testCase.createdAt,
    updatedAt: timestamp(change.now),
  });
}

function readCase(input: unknown): TestCase {
  const parsed = parseTestCase(input);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.data;
}

function timestamp(now?: () => Date): string {
  const date = now ? now() : new Date();
  if (Number.isNaN(date.getTime())) throw new Error("时间不正确");
  return date.toISOString();
}
