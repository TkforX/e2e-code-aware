/**
 * testcase    解析测试需求，生成和修订用例
 * knowledge   按源码查页面、符号和调用
 * executor    执行已经通过审核的用例，顺带留下页面快照
 * evaluator   判断有没有通过，并说明失败停在哪一层
 * report      保存这次执行的证据
 */
export {
  appendCandidateCases,
  approveCase,
  createDraftCase,
  deprecateCase,
  openRevision,
  parseTestCase,
  preconditionSchema,
  testCaseOrigins,
  testCaseSchema,
  testCaseStatuses,
  sourceSliceSchema,
  testDataRequirementSchema,
  updateDraft,
} from "./testcase/TestCase.ts";
export type {
  DraftCaseInput,
  ParseResult,
  Precondition,
  TestCase,
  TestCaseOrigin,
  TestCaseRevision,
  TestCaseStatus,
  SourceSlice,
  TestDataRequirement,
} from "./testcase/TestCase.ts";
export { stepActionSchema, testStepSchema } from "./testcase/TestStep.ts";
export type { StepAction, TestStep } from "./testcase/TestStep.ts";
export {
  assertGeneratedDrafts,
  createCaseGenerator,
  documentExcerptSchema,
  generateCasesInputSchema,
  modelSourceSliceSchema,
} from "./testcase/TestCaseGenerator.ts";
export type {
  CaseDraftModel,
  DocumentExcerpt,
  GenerateCasesInput,
  ModelDraft,
  TestCaseGenerator,
} from "./testcase/TestCaseGenerator.ts";
export { E2EExecutor } from "./executor/E2EExecutor.ts";
export type { E2EExecutorOptions, ExecutorTools } from "./executor/E2EExecutor.ts";
export { CANCELLED_ERROR, TestEvaluator, failureLayers } from "./evaluator/TestEvaluator.ts";
export type {
  AssertionObservation,
  FailureExplanation,
  FailureInput,
  FailureLayer,
  GoalInput,
  GoalVerdict,
  StepObservation,
  StepVerdict,
} from "./evaluator/TestEvaluator.ts";
export { codeReferenceSchema, toCodeReference } from "./knowledge/CodeKnowledgeService.ts";
export type {
  CodeContext,
  CodeExcerpt,
  CodeKnowledgeService,
  CodeReference,
  CodeSymbol,
} from "./knowledge/CodeKnowledgeService.ts";
export {
  addCaseFile,
  approveCaseFile,
  deleteCaseFile,
  listCaseFiles,
  readCaseFile,
  updateCaseFile,
  writeCaseFile,
} from "./review/CaseLibrary.ts";
export { buildTestReport } from "./report/TestReport.ts";
export type { AssertionReport, StepReport, TestReport } from "./report/TestReport.ts";
