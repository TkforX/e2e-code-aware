import type Database from "better-sqlite3";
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
  ensureColumn(db, "projects", "storage_state_path", "ALTER TABLE projects ADD COLUMN storage_state_path TEXT");

  return {
    saveProject(project) {
      db.prepare(
        `INSERT INTO projects (id, name, base_url, login_method, storage_state_path, updated_at)
         VALUES (@id, @name, @baseUrl, @loginMethod, @storageStatePath, @updatedAt)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           base_url = excluded.base_url,
           login_method = excluded.login_method,
           storage_state_path = excluded.storage_state_path,
           updated_at = excluded.updated_at`,
      ).run({ ...project, storageStatePath: project.storageStatePath ?? null });
    },
    getProject(id) {
      const row = db.prepare(`SELECT * FROM projects WHERE id = ?`).get(id) as ProjectRow | undefined;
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
      db.prepare(
        `INSERT INTO documents (id, project_id, name, storage_path, version, content_hash, created_at)
         VALUES (@id, @projectId, @name, @storagePath, @version, @contentHash, @createdAt)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           storage_path = excluded.storage_path,
           version = excluded.version,
           content_hash = excluded.content_hash`,
      ).run(next);
      if (!current || current.contentHash !== document.contentHash) {
        db.prepare(`DELETE FROM document_slices WHERE document_id = ?`).run(next.id);
        const insert = db.prepare(
          `INSERT INTO document_slices (
             document_id, document_version, position, heading, text, start_offset, end_offset
           ) VALUES (@documentId, @documentVersion, @position, @heading, @text, @start, @end)`,
        );
        slices.forEach((slice, position) => {
          insert.run({ ...slice, documentId: next.id, documentVersion: next.version, position });
        });
      }
      return next;
    },
    getDocument(id) {
      const row = db.prepare(`SELECT * FROM documents WHERE id = ?`).get(id) as DocumentRow | undefined;
      return row ? readDocument(row) : undefined;
    },
    listDocuments(projectId) {
      return (db.prepare(`SELECT * FROM documents WHERE project_id = ? ORDER BY name`).all(projectId) as DocumentRow[]).map(
        readDocument,
      );
    },
    listSlices(documentId, version) {
      const rows = db
        .prepare(`SELECT * FROM document_slices WHERE document_id = ? AND document_version = ? ORDER BY position`)
        .all(documentId, version) as SliceRow[];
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
      db.prepare(
        `INSERT INTO tasks (id, project_id, status, updated_at)
         VALUES (@id, @projectId, @status, @updatedAt)
         ON CONFLICT(id) DO UPDATE SET status = excluded.status, updated_at = excluded.updated_at`,
      ).run(task);
    },
    getTask(id) {
      const row = db.prepare(`SELECT * FROM tasks WHERE id = ?`).get(id) as TaskRow | undefined;
      if (!row) return undefined;
      return { id: row.id, projectId: row.project_id, status: row.status, updatedAt: row.updated_at };
    },
    saveSuggestion(suggestion) {
      db.prepare(
        `INSERT INTO locator_suggestions (id, case_id, case_version, step_id, target_json, status)
         VALUES (@id, @caseId, @caseVersion, @stepId, @targetJson, @status)
         ON CONFLICT(id) DO UPDATE SET target_json = excluded.target_json, status = excluded.status`,
      ).run({ ...suggestion, targetJson: JSON.stringify(suggestion.target) });
    },
    listSuggestions(caseId) {
      const rows = db
        .prepare(`SELECT * FROM locator_suggestions WHERE case_id = ? ORDER BY rowid`)
        .all(caseId) as SuggestionRow[];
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
      db.prepare(`UPDATE locator_suggestions SET status = ? WHERE id = ?`).run(status, id);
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

function ensureColumn(db: Database.Database, table: string, column: string, ddl: string): void {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!columns.some((item) => item.name === column)) db.exec(ddl);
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
