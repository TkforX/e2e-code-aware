/// <reference path="./sql.d.ts" />
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import Database from "better-sqlite3";
import pragmaForeignKeysOnSql from "./sql/pragma-foreign-keys-on.sql";
import createArtifactsSql from "./sql/schema/create-artifacts.sql";
import createDocumentSlicesSql from "./sql/schema/create-document-slices.sql";
import createDocumentsSql from "./sql/schema/create-documents.sql";
import createLocatorSuggestionsSql from "./sql/schema/create-locator-suggestions.sql";
import createProjectsSql from "./sql/schema/create-projects.sql";
import createStepExecutionsSql from "./sql/schema/create-step-executions.sql";
import createTasksSql from "./sql/schema/create-tasks.sql";
import createTestCasesSql from "./sql/schema/create-test-cases.sql";
import createTestExecutionsSql from "./sql/schema/create-test-executions.sql";
import createTestStepsSql from "./sql/schema/create-test-steps.sql";

/** 填写值和密码不进这些表。用例正文仍在 JSON 文件里。 */
const schemaSql = [
  createTestCasesSql,
  createTestStepsSql,
  createTestExecutionsSql,
  createStepExecutionsSql,
  createArtifactsSql,
  createProjectsSql,
  createDocumentsSql,
  createDocumentSlicesSql,
  createTasksSql,
  createLocatorSuggestionsSql,
];

/** 执行记录和审核库共用同一个文件。打开时建表，并打开外键。 */
export function openSqlite(filePath: string): Database.Database {
  mkdirSync(dirname(filePath), { recursive: true });
  const db = new Database(filePath);
  db.exec(pragmaForeignKeysOnSql);
  for (const sql of schemaSql) db.exec(sql);
  return db;
}
