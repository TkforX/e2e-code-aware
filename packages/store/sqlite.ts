import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import Database from "better-sqlite3";
import { schemaSql } from "./schema.ts";

/** 执行记录和审核库共用同一个文件。打开时建表，并打开外键。 */
export function openSqlite(filePath: string): Database.Database {
  mkdirSync(dirname(filePath), { recursive: true });
  const db = new Database(filePath);
  db.pragma("foreign_keys = ON");
  db.exec(schemaSql);
  return db;
}
