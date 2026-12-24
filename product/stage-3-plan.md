# 阶段 3 执行计划

按 [product.md](product.md) 第 115–133 行做源码感知。范围只覆盖阶段 3，不做阶段 4 的失败分类和 git diff 影响分析。

## 现状

阶段 2 已经能从手册生成 `document` 草稿。生成入口仍要求至少一段文档。

- `packages/e2e/testcase/TestCaseGenerator.ts` 里 `sources` 最少 1 段，产出固定为 `origin: "document"`。
- `apps/cli/workspace.ts` 在没有切片时直接报「还没有导入文档」。
- `packages/e2e/knowledge/CodeKnowledgeService.ts` 只有类型，没有索引实现，也没有 `packages/code-knowledge`。
- 项目配置还没有 `repositoryPath`。执行记录虽有 `gitCommitSha` 字段，但 `run` 还没写入。
- 审核页能显示 `origin`，还不能点回源码文件和符号。
- `mock/` 目前是静态 HTML，没有 API 和后端函数。阶段 3 验收要沿「页面 → API → 后端」往下查，演示代码需要补上这一层。

## 目标

1. 按 commit 给本地仓库建索引，索引库和业务库分开。
2. 生成用例时，模型同时拿到文档切片和当前 commit 的源码上下文。
3. 有手册时，保留已有 `document` 用例，只追加 `code` / `suggested`。
4. 没有手册时，不要求先 `import`，只根据源码起草候选草稿。
5. 源码用例带 `CodeReference`，审核页能点回文件和符号。
6. 执行记录写入当时的 Git commit。

```mermaid
flowchart LR
  repo["本地仓库加 commit"] --> index["code-knowledge 建索引"]
  index --> codeDb[".e2e-aware/code.sqlite"]
  docs["手册切片"] --> generate["generate"]
  codeDb --> generate
  generate --> drafts["draft 用例"]
  drafts --> review["审核页"]
  review --> run["run 只执行 approved"]
```

## 实施顺序

### 1. 补演示仓库，让查询链成立

在 `mock/` 增加一小段可索引的实现，锁定一种写法：静态页面加常规 REST。

- 页面：登录、首页、创建订单，保持现有选择器。
- 前端：表单提交打到 `/api/orders`。
- 后端：创建订单接口，包含缺必填、金额非法、未登录三类判断。
- 手册可以继续用现有 `mock/manual.md`。无手册验收时不导入它。

这样「创建订单」才能打开页面、事件、API 和后端函数。

### 2. 新建 `packages/code-knowledge`

实现 `product.md` 里的 `CodeKnowledgeService`：

- `indexRepository({ projectId, repoPath, commitSha })`
- `searchSymbols` / `getCallers` / `getCallees` / `getSourceContext`
- `getImpactRadius` 先实现查询能力，阶段 3 不做 diff 影响列表

约定：

- 用 tree-sitter，版本放进 `pnpm-workspace.yaml` 的 catalog。
- 索引文件是 `.e2e-aware/code.sqlite`，不写进 `e2e.sqlite`。
- 只索引当前 commit 的文本。密钥、Cookie、账号不进索引，也不进模型上下文。
- 先覆盖 `mock/` 这种 HTML + JS + 一个 REST 处理函数。微前端、跨仓库、动态表单不做。

单测用临时目录里的小仓库，不启动浏览器。至少覆盖：建索引、按「创建订单」找到页面和接口、沿调用找到校验函数。

### 3. 项目配置和索引命令

- `init` 增加可选 `--repository`，写入 `project.json` 的 `repositoryPath`。
- 新增 `e2e-aware index`：读取仓库路径，解析当前 `HEAD` 的 commit，调用 `indexRepository`。
- 没有仓库路径或不是 Git 仓库时直接失败，不写半成品索引。
- `generate` 和 `ui` 继续由 CLI 拉起，不拆索引进程。页面只调 CLI 接口，不打开 `code.sqlite`。

### 4. 改生成器，让文档和源码都能起草

扩展生成输入，不再强制「至少一段文档」：

- 有文档、无索引：保持现在的 `document` 生成。
- 有文档、有索引：先不动已有用例，再追加手册没写的候选。
- 无文档、有索引：只根据源码上下文生成。
- 无文档、无索引：失败，提示先导入文档或先建索引。

生成规则：

- 文档用例仍是 `origin: "document"`，必须带 `sourceDocumentIds` 和段落。
- 源码用例是 `origin: "code"` 或 `"suggested"`，必须带 `codeReferences`，状态是 `draft`。
- 已通过的 `document` 用例不改写。id 冲突时失败，不覆盖旧文件。
- 金额必须大于 0 这类判断只生成候选，提示词里写明这不是已确认需求。
- 密码继续写成 `$secret:E2E_PASSWORD`。
- 生成失败不落盘半成品，沿用现在的回滚。

模型适配仍放在 `apps/cli/model.ts`。`packages/e2e` 只负责校验草稿、区分来源、调用 `appendCandidateCases`。

### 5. 审核页和执行记录

- `apps/ui/src/components/CasesPanel.vue` 对 `code` / `suggested` 显示来源，并列出 `CodeReference`。
- 点击源码位置时，由 CLI 读索引上下文后返回文件、符号、行号和片段。页面不直接读 `code.sqlite`。
- `run` 时读取当前仓库 `HEAD`，写入报告和 SQLite 的 `gitCommitSha`。没有仓库时这一项可以空着，阶段 2 的跑法保持不变。

### 6. 验收

有手册：

1. `init`、`import mock/manual.md`、`index`、`generate`。
2. 已有文档用例还在。
3. 从「创建订单」能在审核页打开对应页面、API 和后端函数。
4. 至少出现缺必填、非法值、无权限三类候选。
5. 未通过的候选执行 `run` 时被跳过或不被执行。

没有手册：

1. 新的数据目录里只 `init` 和 `index`，不 `import`。
2. `generate` 仍能写出候选草稿。
3. 草稿来源是 `code` 或 `suggested`，并带源码位置。

然后再跑现有 `pnpm test`、相关 typecheck，以及阶段 2 那三条已通过用例，确认旧流程没被破坏。

## 主要改动面

- 新增：`packages/code-knowledge/`
- 生成：`packages/e2e/testcase/TestCaseGenerator.ts`、`apps/cli/model.ts`、`apps/cli/workspace.ts`
- 命令：`apps/cli/args.ts`、`apps/cli/main.ts`、`apps/cli/project.ts`
- 执行：`apps/cli/run.ts`，把 commit 传给执行器
- 审核：`apps/cli/uiServer.ts`、`apps/ui/src/components/CasesPanel.vue`
- 演示：`mock/` 补 API 和后端校验
- 文档：README 的阶段 3 状态，等验收后再改成已完成

## 明确不做

- 不自动改定位器。
- 不做失败原因分类。
- 不做 git diff 后该重跑哪些用例。
- 不把索引库并进业务库。
- 不让模型直接写 Playwright 脚本。
