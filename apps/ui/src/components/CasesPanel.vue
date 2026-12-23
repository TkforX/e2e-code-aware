<script setup lang="ts">
import { ref } from "vue";
import { errorMessage, postJson } from "../api.ts";
import type { CaseInfo, DocumentInfo, SourceSlice, SuggestionInfo } from "../types.ts";

const props = defineProps<{
  cases: CaseInfo[];
  documents: DocumentInfo[];
  projectId: string;
  suggestions: SuggestionInfo[];
}>();

const emit = defineEmits<{
  changed: [];
  error: [message: string];
  openSlice: [slice: SourceSlice];
  run: [id: string];
}>();

const editingId = ref("");
const editName = ref("");
const editSteps = ref("");
const newId = ref("");
const newName = ref("");
const newSteps = ref("");

function sliceText(slice: SourceSlice): string {
  const document = props.documents.find((item) => item.id === slice.documentId);
  return document?.slices.find((item) => item.start === slice.start)?.text ?? slice.heading;
}

function caseSuggestions(item: CaseInfo): SuggestionInfo[] {
  return props.suggestions.filter((entry) => entry.caseId === item.id && entry.caseVersion === item.version);
}

function startEdit(item: CaseInfo): void {
  editingId.value = item.id;
  editName.value = item.name;
  editSteps.value = JSON.stringify(item.steps, null, 2);
}

async function saveEdit(id: string): Promise<void> {
  try {
    const steps = JSON.parse(editSteps.value) as unknown;
    await postJson(`/api/cases/${id}/update`, { name: editName.value, steps });
    editingId.value = "";
    emit("changed");
  } catch (caught) {
    emit("error", errorMessage(caught, "保存失败"));
  }
}

async function addCase(): Promise<void> {
  try {
    const steps = JSON.parse(newSteps.value) as unknown;
    const documentId = props.documents[0]?.id;
    if (!documentId) throw new Error("先导入文档，再手写用例");
    await postJson("/api/cases", {
      id: newId.value,
      projectId: props.projectId,
      name: newName.value,
      origin: "document",
      sourceDocumentIds: [documentId],
      steps,
    });
    newId.value = "";
    newName.value = "";
    newSteps.value = "";
    emit("changed");
  } catch (caught) {
    emit("error", errorMessage(caught, "新增失败"));
  }
}

async function approve(id: string): Promise<void> {
  try {
    await postJson(`/api/cases/${id}/approve`, {});
    emit("changed");
  } catch (caught) {
    emit("error", errorMessage(caught, "审核失败"));
  }
}

async function remove(id: string): Promise<void> {
  try {
    await postJson(`/api/cases/${id}/delete`, {});
    emit("changed");
  } catch (caught) {
    emit("error", errorMessage(caught, "删除失败"));
  }
}
</script>

<template>
  <section>
    <article class="composer">
      <strong>手写新增</strong>
      <p>
        <input v-model="newId" placeholder="用例 id" />
        <input v-model="newName" placeholder="名称" />
      </p>
      <textarea v-model="newSteps" rows="6" placeholder="步骤 JSON"></textarea>
      <button class="action" @click="addCase">新增草稿</button>
    </article>

    <article v-for="item in cases" :key="item.id + item.version">
      <header>
        <strong>{{ item.name }}</strong>
        <span>{{ item.status }} · v{{ item.version }} · {{ item.origin }}</span>
      </header>
      <p v-for="slice in item.sourceSlices" :key="slice.start">
        <button class="linkish" @click="emit('openSlice', slice)">原文：{{ sliceText(slice) }}</button>
      </p>
      <div class="actions">
        <button v-if="item.status !== 'deprecated'" class="action" @click="startEdit(item)">修改</button>
        <button v-if="item.status === 'draft'" class="action" @click="approve(item.id)">通过</button>
        <button class="action" @click="remove(item.id)">删除</button>
        <button v-if="item.status === 'approved'" class="action" @click="emit('run', item.id)">执行</button>
      </div>
      <div v-if="editingId === item.id" class="editor">
        <input v-model="editName" />
        <textarea v-model="editSteps" rows="8"></textarea>
        <button class="action" @click="saveEdit(item.id)">保存</button>
      </div>
      <p v-for="suggestion in caseSuggestions(item)" :key="suggestion.id" class="hint">
        已复用定位 {{ suggestion.stepId }}：{{ JSON.stringify(suggestion.target) }}
      </p>
    </article>
  </section>
</template>

<style scoped>
article {
  background: var(--panel);
  border: 1px solid var(--line);
  padding: 16px 18px;
  margin-bottom: 14px;
}

header {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
}

input,
textarea {
  width: 100%;
  margin: 0 0 8px;
  padding: 8px 10px;
  border: 1px solid var(--line);
  background: white;
}

.composer p {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.action {
  border: 1px solid var(--rule);
  background: var(--rule);
  color: white;
  padding: 6px 10px;
}

.linkish {
  border: 0;
  background: transparent;
  color: var(--rule);
  padding: 0;
  text-align: left;
}

.editor {
  margin-top: 12px;
}

.hint {
  color: var(--muted);
  font-size: 14px;
}
</style>
