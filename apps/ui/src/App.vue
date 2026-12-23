<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { errorMessage, getJson, postJson } from "./api.ts";
import CasesPanel from "./components/CasesPanel.vue";
import DocumentsPanel from "./components/DocumentsPanel.vue";
import ReportsPanel from "./components/ReportsPanel.vue";
import RunPanel from "./components/RunPanel.vue";
import type {
  CaseInfo,
  DocumentInfo,
  ProjectInfo,
  ReportRun,
  SliceHighlight,
  SourceSlice,
  SuggestionInfo,
  TabId,
} from "./types.ts";

const tabs: Array<{ id: TabId; label: string }> = [
  { id: "documents", label: "文档" },
  { id: "cases", label: "用例审核" },
  { id: "run", label: "执行过程" },
  { id: "reports", label: "报告" },
];

const tab = ref<TabId>("documents");
const project = ref<ProjectInfo | null>(null);
const task = ref<{ status: string | null } | null>(null);
const documents = ref<DocumentInfo[]>([]);
const cases = ref<CaseInfo[]>([]);
const suggestions = ref<SuggestionInfo[]>([]);
const reports = ref<ReportRun[]>([]);
const running = ref("");
const highlight = ref<SliceHighlight | null>(null);
const error = ref("");

const approvedCases = computed(() => cases.value.filter((item) => item.status === "approved"));

onMounted(() => {
  void reload();
});

async function reload(): Promise<void> {
  error.value = "";
  try {
    project.value = await getJson<ProjectInfo | null>("/api/project");
    task.value = await getJson<{ status: string | null }>("/api/task");
    documents.value = await getJson<DocumentInfo[]>("/api/documents");
    cases.value = await getJson<CaseInfo[]>("/api/cases");
    suggestions.value = await getJson<SuggestionInfo[]>("/api/suggestions");
    reports.value = await getJson<ReportRun[]>("/api/reports");
  } catch (caught) {
    error.value = errorMessage(caught, "读取失败");
  }
}

function openSlice(slice: SourceSlice): void {
  tab.value = "documents";
  highlight.value = { documentId: slice.documentId, start: slice.start };
}

async function runCase(id: string): Promise<void> {
  running.value = id;
  tab.value = "run";
  error.value = "";
  try {
    await postJson("/api/run", { caseId: id });
    await reload();
    tab.value = "reports";
  } catch (caught) {
    error.value = errorMessage(caught, "执行失败");
  } finally {
    running.value = "";
  }
}
</script>

<template>
  <header class="top">
    <div>
      <p class="eyebrow">本机审核</p>
      <h1>e2e-aware</h1>
    </div>
    <p v-if="project" class="meta">{{ project.name }} · {{ project.baseUrl }} · {{ project.loginMethod }}</p>
    <p v-if="task?.status" class="task">任务 {{ task.status }}</p>
  </header>

  <nav>
    <button
      v-for="item in tabs"
      :key="item.id"
      :aria-current="tab === item.id ? 'true' : undefined"
      @click="tab = item.id"
    >
      {{ item.label }}
    </button>
  </nav>

  <main>
    <p v-if="error" class="error">{{ error }}</p>
    <DocumentsPanel v-if="tab === 'documents'" :documents="documents" :highlight="highlight" />
    <CasesPanel
      v-else-if="tab === 'cases'"
      :cases="cases"
      :documents="documents"
      :project-id="project?.id ?? 'local'"
      :suggestions="suggestions"
      @changed="reload"
      @error="error = $event"
      @open-slice="openSlice"
      @run="runCase"
    />
    <RunPanel
      v-else-if="tab === 'run'"
      :cases="approvedCases"
      :latest="reports[0]"
      :running="running"
      @run="runCase"
    />
    <ReportsPanel v-else :reports="reports" />
  </main>
</template>

<style scoped>
.top {
  display: grid;
  gap: 8px;
  padding: 28px 32px 18px;
  border-bottom: 1px solid var(--line);
}

.eyebrow {
  margin: 0;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--rule);
  font-size: 12px;
}

h1 {
  margin: 4px 0 0;
  font-size: 32px;
  font-weight: 600;
}

.meta,
.task {
  margin: 0;
  color: var(--muted);
}

nav {
  display: flex;
  gap: 0;
  padding: 0 32px;
  border-bottom: 1px solid var(--line);
}

nav button {
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  padding: 14px 16px;
  color: var(--muted);
}

nav button[aria-current="true"] {
  color: var(--ink);
  border-bottom-color: var(--mark);
}

main {
  padding: 24px 32px 48px;
}

.error {
  margin: 0 0 16px;
  color: #8d2f1b;
}
</style>
