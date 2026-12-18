import { z } from "zod";
import { issueText } from "../issue.ts";

/**
 * 写在用例上的源码位置。
 * 索引内部的 symbol id 不进业务数据，所以这里没有 id。
 */
export const codeReferenceSchema = z
  .strictObject({
    repositoryId: z.string().min(1, "repositoryId 不能为空"),
    commitSha: z.string().min(1, "commitSha 不能为空"),
    filePath: z.string().min(1, "filePath 不能为空"),
    symbolName: z.string().min(1).optional(),
    startLine: z.number().int().positive().optional(),
    endLine: z.number().int().positive().optional(),
  })
  .superRefine((value, context) => {
    if (value.startLine !== undefined && value.endLine !== undefined && value.endLine < value.startLine) {
      context.addIssue("endLine 不能小于 startLine");
    }
  });

export type CodeReference = z.infer<typeof codeReferenceSchema>;

export interface CodeSymbol {
  id: string;
  repositoryId: string;
  commitSha: string;
  filePath: string;
  symbolName: string;
  startLine?: number;
  endLine?: number;
}

export interface CodeExcerpt {
  filePath: string;
  startLine: number;
  endLine: number;
  text: string;
}

export interface CodeContext {
  commitSha: string;
  symbols: readonly CodeSymbol[];
  excerpts: readonly CodeExcerpt[];
}

/**
 * Agent 查源码走这里：路由、组件、事件和 API。
 * 当前页面长什么样不在索引里，执行时的快照记在报告上。
 * 阶段 3 才有索引实现。索引库和业务库分开。
 */
export interface CodeKnowledgeService {
  indexRepository(input: { projectId: string; repoPath: string; commitSha: string }): Promise<void>;
  searchSymbols(query: string): Promise<readonly CodeSymbol[]>;
  getCallers(symbolId: string): Promise<readonly CodeSymbol[]>;
  getCallees(symbolId: string): Promise<readonly CodeSymbol[]>;
  /** depth 从 1 起，只沿调用关系展开。 */
  getImpactRadius(symbolId: string, depth: number): Promise<readonly CodeSymbol[]>;
  getSourceContext(query: string): Promise<CodeContext>;
}

export function toCodeReference(symbol: CodeSymbol): CodeReference {
  const raw: Record<string, unknown> = {
    repositoryId: symbol.repositoryId,
    commitSha: symbol.commitSha,
    filePath: symbol.filePath,
    symbolName: symbol.symbolName,
  };
  if (symbol.startLine !== undefined) raw.startLine = symbol.startLine;
  if (symbol.endLine !== undefined) raw.endLine = symbol.endLine;
  const parsed = codeReferenceSchema.safeParse(raw);
  if (!parsed.success) throw new Error(issueText(parsed.error));
  return parsed.data;
}
