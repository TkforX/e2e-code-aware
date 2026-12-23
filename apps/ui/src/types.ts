export type TabId = "documents" | "cases" | "run" | "reports";

export interface ProjectInfo {
  id: string;
  name: string;
  baseUrl: string;
  loginMethod: string;
}

export interface DocumentSlice {
  documentId: string;
  position: number;
  heading: string;
  text: string;
  start: number;
  end: number;
}

export interface DocumentInfo {
  id: string;
  name: string;
  version: number;
  slices: DocumentSlice[];
}

export interface SourceSlice {
  documentId: string;
  heading: string;
  start: number;
  end: number;
}

export interface CaseStep {
  id: string;
  description: string;
  action: unknown;
  expectedResult: string;
  assertions: unknown[];
}

export interface CaseInfo {
  id: string;
  name: string;
  status: string;
  version: number;
  origin: string;
  sourceSlices?: SourceSlice[];
  steps: CaseStep[];
}

export interface SuggestionInfo {
  id: string;
  caseId: string;
  caseVersion: number;
  stepId: string;
  target: unknown;
}

export interface StepReport {
  stepId: string;
  status: string;
  actionOk?: boolean;
  assertionPassed?: boolean;
  screenshotPath?: string;
}

export interface ReportRun {
  name: string;
  reportPath: string;
  report: {
    id: string;
    status: string;
    steps: StepReport[];
  };
}

export interface SliceHighlight {
  documentId: string;
  start: number;
}
