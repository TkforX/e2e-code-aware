/// <reference path="./sql.d.ts" />
import type Database from "better-sqlite3";
import deleteDocumentSlicesSql from "./sql/library/delete-document-slices.sql";
import insertDocumentSliceSql from "./sql/library/insert-document-slice.sql";
import selectDocumentByIdSql from "./sql/library/select-document-by-id.sql";
import selectDocumentSlicesSql from "./sql/library/select-document-slices.sql";
import selectDocumentsByProjectSql from "./sql/library/select-documents-by-project.sql";
import selectLocatorSuggestionsByCaseSql from "./sql/library/select-locator-suggestions-by-case.sql";
import selectProjectByIdSql from "./sql/library/select-project-by-id.sql";
import selectTaskByIdSql from "./sql/library/select-task-by-id.sql";
import updateLocatorSuggestionStatusSql from "./sql/library/update-locator-suggestion-status.sql";
import upsertDocumentSql from "./sql/library/upsert-document.sql";
import upsertLocatorSuggestionSql from "./sql/library/upsert-locator-suggestion.sql";
import upsertProjectSql from "./sql/library/upsert-project.sql";
import upsertTaskSql from "./sql/library/upsert-task.sql";
import addProjectsStorageStatePathSql from "./sql/migrate/add-projects-storage-state-path.sql";
import pragmaTableInfoProjectsSql from "./sql/migrate/pragma-table-info-projects.sql";
import { openSqlite } from "./sqlite.ts";

export interface StoredProject {
  id: string;
  name: string;
  baseUrl: string;
  loginMethod: "password" | "storageState";
  storageStatePath?: string;
  updatedAt: string;
}

export interface StoredDocument {
  id: string;
  projectId: string;
  name: string;
  storagePath: string;
  version: number;
  contentHash: string;
  createdAt: string;
}

export interface StoredSlice {
  documentId: string;
  documentVersion: number;
  position: number;
  heading: string;
  text: string;
  start: number;
  end: number;
}

export interface StoredTask {
  id: string;
  projectId: string;
  status: string;
  updatedAt: string;
}

export interface StoredSuggestion {
  id: string;
  caseId: string;
  caseVersion: number;
  stepId: string;
  target: unknown;
  status: "pending" | "accepted" | "dismissed";
}

export interface LibraryStore {
  saveProject(project: StoredProject): void;
  getProject(id: string): StoredProject | undefined;
  /** 内容没变就保持原版本。变了就加一，并换掉切片。 */
  saveDocument(document: StoredDocument, slices: readonly Omit<StoredSlice, "documentVersion">[]): StoredDocument;
  getDocument(id: string): StoredDocument | undefined;
  listDocuments(projectId: string): StoredDocument[];
  listSlices(documentId: string, version: number): StoredSlice[];
  saveTask(task: StoredTask): void;
  getTask(id: string): StoredTask | undefined;
  saveSuggestion(suggestion: StoredSuggestion): void;
  listSuggestions(caseId: string): StoredSuggestion[];
  setSuggestionStatus(id: string, status: StoredSuggestion["status"]): void;
  close(): void;
}

export function openLibrary(filePath: string): LibraryStore {
  const db = openSqlite(filePath);
  ensureProjectsStorageStatePath(db);

  return {
    saveProject(project) {
      db.prepare(upsertProjectSql).run({ ...project, storageStatePath: project.storageStatePath ?? null });
    },
    getProject(id) {
      const row = db.prepare(selectProjectByIdSql).get(id) as ProjectRow | undefined;
      if (!row) return undefined;
      return {
        id: row.id,
        name: row.name,
        baseUrl: row.base_url,
        loginMethod: row.login_method,
        updatedAt: row.updated_at,
        ...(row.storage_state_path ? { storageStatePath: row.storage_state_path } : {}),
      };
    },
    saveDocument(document, slices) {
      const current = this.getDocument(document.id);
      const next: StoredDocument =
        current && current.contentHash === document.contentHash
          ? current
          : { ...document, version: current ? current.version + 1 : 1 };
      db.prepare(upsertDocumentSql).run(next);
      if (!current || current.contentHash !== document.contentHash) {
        db.prepare(deleteDocumentSlicesSql).run(next.id);
        const insert = db.prepare(insertDocumentSliceSql);
        slices.forEach((slice, position) => {
          insert.run({ ...slice, documentId: next.id, documentVersion: next.version, position });
        });
      }
      return next;
    },
    getDocument(id) {
      const row = db.prepare(selectDocumentByIdSql).get(id) as DocumentRow | undefined;
      return row ? readDocument(row) : undefined;
    },
    listDocuments(projectId) {
      return (db.prepare(selectDocumentsByProjectSql).all(projectId) as DocumentRow[]).map(readDocument);
    },
    listSlices(documentId, version) {
      const rows = db.prepare(selectDocumentSlicesSql).all(documentId, version) as SliceRow[];
      return rows.map((row) => ({
        documentId: row.document_id,
        documentVersion: row.document_version,
        position: row.position,
        heading: row.heading,
        text: row.text,
        start: row.start_offset,
        end: row.end_offset,
      }));
    },
    saveTask(task) {
      db.prepare(upsertTaskSql).run(task);
    },
    getTask(id) {
      const row = db.prepare(selectTaskByIdSql).get(id) as TaskRow | undefined;
      if (!row) return undefined;
      return { id: row.id, projectId: row.project_id, status: row.status, updatedAt: row.updated_at };
    },
    saveSuggestion(suggestion) {
      db.prepare(upsertLocatorSuggestionSql).run({ ...suggestion, targetJson: JSON.stringify(suggestion.target) });
    },
    listSuggestions(caseId) {
      const rows = db.prepare(selectLocatorSuggestionsByCaseSql).all(caseId) as SuggestionRow[];
      return rows.map((row) => ({
        id: row.id,
        caseId: row.case_id,
        caseVersion: row.case_version,
        stepId: row.step_id,
        target: JSON.parse(row.target_json) as unknown,
        status: row.status,
      }));
    },
    setSuggestionStatus(id, status) {
      db.prepare(updateLocatorSuggestionStatusSql).run(status, id);
    },
    close() {
      db.close();
    },
  };
}

interface ProjectRow {
  id: string;
  name: string;
  base_url: string;
  login_method: StoredProject["loginMethod"];
  storage_state_path: string | null;
  updated_at: string;
}

interface DocumentRow {
  id: string;
  project_id: string;
  name: string;
  storage_path: string;
  version: number;
  content_hash: string;
  created_at: string;
}

interface SliceRow {
  document_id: string;
  document_version: number;
  position: number;
  heading: string;
  text: string;
  start_offset: number;
  end_offset: number;
}

interface TaskRow {
  id: string;
  project_id: string;
  status: string;
  updated_at: string;
}

interface SuggestionRow {
  id: string;
  case_id: string;
  case_version: number;
  step_id: string;
  target_json: string;
  status: StoredSuggestion["status"];
}

function ensureProjectsStorageStatePath(db: Database.Database): void {
  const columns = db.prepare(pragmaTableInfoProjectsSql).all() as Array<{ name: string }>;
  if (!columns.some((item) => item.name === "storage_state_path")) db.exec(addProjectsStorageStatePathSql);
}

function readDocument(row: DocumentRow): StoredDocument {
  return {
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    storagePath: row.storage_path,
    version: row.version,
    contentHash: row.content_hash,
    createdAt: row.created_at,
  };
}
