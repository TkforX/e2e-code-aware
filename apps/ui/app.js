const { createApp } = Vue;

createApp({
  data() {
    return {
      tab: "documents",
      project: null,
      documents: [],
      cases: [],
      suggestions: [],
      runs: [],
      error: "",
    };
  },
  async mounted() {
    await this.reload();
  },
  methods: {
    async reload() {
      this.error = "";
      try {
        this.project = await getJson("/api/project");
        this.documents = await getJson("/api/documents");
        this.cases = await getJson("/api/cases");
        this.suggestions = await getJson("/api/suggestions");
      } catch (error) {
        this.error = error instanceof Error ? error.message : "读取失败";
      }
    },
    sliceText(slice) {
      const document = this.documents.find((item) => item.id === slice.documentId);
      return document ? document.slices.find((item) => item.start === slice.start)?.text ?? slice.heading : slice.heading;
    },
    async approve(id) {
      await postJson(`/api/cases/${id}/approve`, {});
      await this.reload();
    },
    async remove(id) {
      await postJson(`/api/cases/${id}/delete`, {});
      await this.reload();
    },
    async accept(id) {
      await postJson(`/api/suggestions/${encodeURIComponent(id)}/accept`, {});
      await this.reload();
    },
    async runCase(id) {
      const result = await postJson("/api/run", { caseId: id });
      this.runs = result.runs ?? [];
      this.tab = "reports";
    },
  },
  template: `
    <header>e2e-aware 审核</header>
    <nav>
      <button :aria-current="tab === 'documents'" @click="tab = 'documents'">文档</button>
      <button :aria-current="tab === 'cases'" @click="tab = 'cases'">用例审核</button>
      <button :aria-current="tab === 'run'" @click="tab = 'run'">执行过程</button>
      <button :aria-current="tab === 'reports'" @click="tab = 'reports'">报告</button>
    </nav>
    <main>
      <p v-if="error">{{ error }}</p>
      <p v-if="project">{{ project.name }} · {{ project.baseUrl }} · {{ project.loginMethod }}</p>
      <section v-if="tab === 'documents'">
        <article v-for="document in documents" :key="document.id">
          <strong>{{ document.name }}</strong> · 版本 {{ document.version }}
          <pre v-for="slice in document.slices" :key="slice.position">{{ slice.heading }}：{{ slice.text }}</pre>
        </article>
      </section>
      <section v-if="tab === 'cases'">
        <article v-for="item in cases" :key="item.id + item.version">
          <strong>{{ item.name }}</strong> · {{ item.status }} · v{{ item.version }} · {{ item.origin }}
          <p v-for="slice in item.sourceSlices" :key="slice.start">原文：{{ sliceText(slice) }}</p>
          <button class="action" v-if="item.status === 'draft'" @click="approve(item.id)">通过</button>
          <button class="action" @click="remove(item.id)">删除</button>
          <button class="action" v-if="item.status === 'approved'" @click="runCase(item.id)">执行</button>
          <p v-for="suggestion in suggestions.filter((entry) => entry.caseId === item.id && entry.status === 'pending')" :key="suggestion.id">
            定位建议 {{ suggestion.stepId }}：{{ JSON.stringify(suggestion.target) }}
            <button class="action" @click="accept(suggestion.id)">写入新草稿</button>
          </p>
        </article>
      </section>
      <section v-if="tab === 'run'">
        <article v-for="item in cases.filter((entry) => entry.status === 'approved')" :key="item.id">
          {{ item.name }}
          <button class="action" @click="runCase(item.id)">执行</button>
        </article>
      </section>
      <section v-if="tab === 'reports'">
        <article v-for="run in runs" :key="run.report.id">
          <strong>{{ run.name }}</strong> · {{ run.report.status }}
          <p v-for="step in run.report.steps" :key="step.stepId">
            {{ step.stepId }} · {{ step.status }} · 截图 {{ step.screenshotPath || "无" }}
          </p>
        </article>
      </section>
    </main>
  `,
}).mount("#app");

async function getJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(await response.text());
  return response.json();
}

async function postJson(url, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(await response.text());
  return response.json();
}
