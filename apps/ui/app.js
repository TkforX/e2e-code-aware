const { createApp } = Vue;

createApp({
  data() {
    return {
      tab: "documents",
      project: null,
      task: null,
      documents: [],
      cases: [],
      suggestions: [],
      reports: [],
      running: "",
      highlight: null,
      error: "",
      editingId: "",
      editName: "",
      editSteps: "",
      newId: "",
      newName: "",
      newSteps: "",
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
        this.task = await getJson("/api/task");
        this.documents = await getJson("/api/documents");
        this.cases = await getJson("/api/cases");
        this.suggestions = await getJson("/api/suggestions");
        this.reports = await getJson("/api/reports");
      } catch (error) {
        this.error = error instanceof Error ? error.message : "读取失败";
      }
    },
    sliceText(slice) {
      const document = this.documents.find((item) => item.id === slice.documentId);
      return document ? document.slices.find((item) => item.start === slice.start)?.text ?? slice.heading : slice.heading;
    },
    openSlice(slice) {
      this.tab = "documents";
      this.highlight = { documentId: slice.documentId, start: slice.start };
    },
    sliceClass(documentId, slice) {
      return this.highlight && this.highlight.documentId === documentId && this.highlight.start === slice.start
        ? "hit"
        : "";
    },
    startEdit(item) {
      this.editingId = item.id;
      this.editName = item.name;
      this.editSteps = JSON.stringify(item.steps, null, 2);
    },
    async saveEdit(id) {
      try {
        const steps = JSON.parse(this.editSteps);
        await postJson(`/api/cases/${id}/update`, { name: this.editName, steps });
        this.editingId = "";
        await this.reload();
      } catch (error) {
        this.error = error instanceof Error ? error.message : "保存失败";
      }
    },
    async addCase() {
      try {
        await this.createCase();
      } catch (error) {
        this.error = error instanceof Error ? error.message : "新增失败";
      }
    },
    async createCase() {
      const steps = JSON.parse(this.newSteps);
      const documentId = this.documents[0]?.id;
      if (!documentId) throw new Error("先导入文档，再手写用例");
      await postJson("/api/cases", {
        id: this.newId,
        projectId: this.project?.id ?? "local",
        name: this.newName,
        origin: "document",
        sourceDocumentIds: [documentId],
        steps,
      });
      this.newId = "";
      this.newName = "";
      this.newSteps = "";
      await this.reload();
    },
    async approve(id) {
      await postJson(`/api/cases/${id}/approve`, {});
      await this.reload();
    },
    async remove(id) {
      await postJson(`/api/cases/${id}/delete`, {});
      await this.reload();
    },
    async runCase(id) {
      this.running = id;
      this.tab = "run";
      this.error = "";
      try {
        await postJson("/api/run", { caseId: id });
        await this.reload();
        this.tab = "reports";
      } catch (error) {
        this.error = error instanceof Error ? error.message : "执行失败";
      } finally {
        this.running = "";
      }
    },
    assertionText(step) {
      if (step.assertionPassed === true) return "断言成立";
      if (step.assertionPassed === false) return "断言不成立";
      if (step.actionOk === false) return "动作没做完";
      return "没有断言";
    },
    shotUrl(path) {
      return `/api/screenshot?path=${encodeURIComponent(path)}`;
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
      <p v-if="task && task.status">任务 {{ task.status }}</p>
      <section v-if="tab === 'documents'">
        <article v-for="document in documents" :key="document.id">
          <strong>{{ document.name }}</strong> · 版本 {{ document.version }}
          <pre
            v-for="slice in document.slices"
            :key="slice.position"
            :class="sliceClass(document.id, slice)"
          >{{ slice.heading }}：{{ slice.text }}</pre>
        </article>
      </section>
      <section v-if="tab === 'cases'">
        <article>
          <strong>手写新增</strong>
          <p><input v-model="newId" placeholder="用例 id" /> <input v-model="newName" placeholder="名称" /></p>
          <textarea v-model="newSteps" rows="6" placeholder="步骤 JSON"></textarea>
          <button class="action" @click="addCase">新增草稿</button>
        </article>
        <article v-for="item in cases" :key="item.id + item.version">
          <strong>{{ item.name }}</strong> · {{ item.status }} · v{{ item.version }} · {{ item.origin }}
          <p v-for="slice in item.sourceSlices" :key="slice.start">
            <button class="action" @click="openSlice(slice)">原文：{{ sliceText(slice) }}</button>
          </p>
          <button class="action" v-if="item.status !== 'deprecated'" @click="startEdit(item)">修改</button>
          <button class="action" v-if="item.status === 'draft'" @click="approve(item.id)">通过</button>
          <button class="action" @click="remove(item.id)">删除</button>
          <button class="action" v-if="item.status === 'approved'" @click="runCase(item.id)">执行</button>
          <div v-if="editingId === item.id">
            <p><input v-model="editName" /></p>
            <textarea v-model="editSteps" rows="8"></textarea>
            <button class="action" @click="saveEdit(item.id)">保存</button>
          </div>
          <p v-for="suggestion in suggestions.filter((entry) => entry.caseId === item.id && entry.caseVersion === item.version)" :key="suggestion.id">
            已复用定位 {{ suggestion.stepId }}：{{ JSON.stringify(suggestion.target) }}
          </p>
        </article>
      </section>
      <section v-if="tab === 'run'">
        <p v-if="running">正在执行 {{ running }}</p>
        <article v-for="item in cases.filter((entry) => entry.status === 'approved')" :key="item.id">
          {{ item.name }}
          <button class="action" :disabled="Boolean(running)" @click="runCase(item.id)">执行</button>
        </article>
        <article v-if="reports[0]">
          <strong>最近一次 {{ reports[0].name }}</strong> · {{ reports[0].report.status }}
          <p v-for="step in reports[0].report.steps" :key="step.stepId">
            {{ step.stepId }} · {{ step.status }} · {{ assertionText(step) }}
          </p>
        </article>
      </section>
      <section v-if="tab === 'reports'">
        <article v-for="run in reports" :key="run.report.id">
          <strong>{{ run.name }}</strong> · {{ run.report.status }}
          <p v-for="step in run.report.steps" :key="step.stepId">
            {{ step.stepId }} · {{ step.status }} · {{ assertionText(step) }}
            <a v-if="step.screenshotPath" :href="shotUrl(step.screenshotPath)" target="_blank">截图</a>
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
