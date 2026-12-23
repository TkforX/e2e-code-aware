<script setup lang="ts">
import type { ReportRun, StepReport } from "../types.ts";

defineProps<{
  reports: ReportRun[];
}>();

function assertionText(step: StepReport): string {
  if (step.assertionPassed === true) return "断言成立";
  if (step.assertionPassed === false) return "断言不成立";
  if (step.actionOk === false) return "动作没做完";
  return "没有断言";
}

function shotUrl(path: string): string {
  return `/api/screenshot?path=${encodeURIComponent(path)}`;
}
</script>

<template>
  <section>
    <p v-if="reports.length === 0" class="empty">还没有执行报告。</p>
    <article v-for="run in reports" :key="run.report.id">
      <header>
        <strong>{{ run.name }}</strong>
        <span>{{ run.report.status }}</span>
      </header>
      <p v-for="step in run.report.steps" :key="step.stepId">
        {{ step.stepId }} · {{ step.status }} · {{ assertionText(step) }}
        <a v-if="step.screenshotPath" :href="shotUrl(step.screenshotPath)" target="_blank">截图</a>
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
  margin-bottom: 8px;
}

a {
  margin-left: 8px;
  color: var(--mark);
}

.empty {
  color: var(--muted);
}
</style>
