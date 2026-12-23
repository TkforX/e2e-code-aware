<script setup lang="ts">
import type { CaseInfo, ReportRun, StepReport } from "../types.ts";

defineProps<{
  cases: CaseInfo[];
  latest?: ReportRun;
  running: string;
}>();

const emit = defineEmits<{
  run: [id: string];
}>();

function assertionText(step: StepReport): string {
  if (step.assertionPassed === true) return "断言成立";
  if (step.assertionPassed === false) return "断言不成立";
  if (step.actionOk === false) return "动作没做完";
  return "没有断言";
}
</script>

<template>
  <section>
    <p v-if="running" class="running">正在执行 {{ running }}</p>
    <p v-if="cases.length === 0" class="empty">还没有审核通过的用例。</p>
    <article v-for="item in cases" :key="item.id">
      <span>{{ item.name }}</span>
      <button class="action" :disabled="Boolean(running)" @click="emit('run', item.id)">执行</button>
    </article>
    <article v-if="latest">
      <strong>最近一次 {{ latest.name }}</strong> · {{ latest.report.status }}
      <p v-for="step in latest.report.steps" :key="step.stepId">
        {{ step.stepId }} · {{ step.status }} · {{ assertionText(step) }}
      </p>
    </article>
  </section>
</template>

<style scoped>
article {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 10px;
  background: var(--panel);
  border: 1px solid var(--line);
  padding: 14px 16px;
  margin-bottom: 12px;
}

article p,
article strong {
  width: 100%;
}

.action {
  border: 1px solid var(--rule);
  background: var(--rule);
  color: white;
  padding: 6px 10px;
}

.action:disabled {
  opacity: 0.5;
  cursor: default;
}

.running,
.empty {
  color: var(--muted);
}
</style>
