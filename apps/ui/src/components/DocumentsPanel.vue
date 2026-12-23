<script setup lang="ts">
import type { DocumentInfo, SliceHighlight } from "../types.ts";

defineProps<{
  documents: DocumentInfo[];
  highlight: SliceHighlight | null;
}>();

function sliceClass(documentId: string, start: number, highlight: SliceHighlight | null): string {
  if (highlight && highlight.documentId === documentId && highlight.start === start) return "hit";
  return "";
}
</script>

<template>
  <section>
    <p v-if="documents.length === 0" class="empty">还没有导入文档。</p>
    <article v-for="document in documents" :key="document.id">
      <header>
        <strong>{{ document.name }}</strong>
        <span>版本 {{ document.version }}</span>
      </header>
      <pre
        v-for="slice in document.slices"
        :key="slice.position"
        :class="sliceClass(document.id, slice.start, highlight)"
      >{{ slice.heading }}：{{ slice.text }}</pre>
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

pre {
  margin: 0 0 8px;
  white-space: pre-wrap;
  font-family: "Songti SC", "Noto Serif SC", serif;
}

.hit {
  background: var(--hit);
}

.empty {
  color: var(--muted);
}
</style>
