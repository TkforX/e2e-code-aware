import { expect, test } from "vitest";
import { toCodeReference, type CodeSymbol } from "./CodeKnowledgeService.ts";

const symbol: CodeSymbol = {
  id: "sym-1",
  repositoryId: "repo",
  commitSha: "abc",
  filePath: "src/order.ts",
  symbolName: "createOrder",
  startLine: 10,
  endLine: 20,
};

test("写回用例时丢掉索引内部 id", () => {
  expect(toCodeReference(symbol)).toEqual({
    repositoryId: "repo",
    commitSha: "abc",
    filePath: "src/order.ts",
    symbolName: "createOrder",
    startLine: 10,
    endLine: 20,
  });
  expect(toCodeReference({ ...symbol, startLine: undefined, endLine: undefined })).toEqual({
    repositoryId: "repo",
    commitSha: "abc",
    filePath: "src/order.ts",
    symbolName: "createOrder",
  });
});

test("行号倒过来不能变成引用", () => {
  expect(() => toCodeReference({ ...symbol, startLine: 30, endLine: 10 })).toThrow("endLine 不能小于 startLine");
});
