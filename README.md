# e2e-aware

源码感知的 E2E 测试工具。开源，默认跑在使用者自己的机器上。

使用者给一份业务操作文档和被测 Web 应用。工具生成结构化测试用例，人审核并补上账号和数据，然后用 Playwright 执行。通过或失败都留下能核对的证据。仓库接进来之后，用例挂到具体`文件和符号上，代码变更时列出该重跑的用例。`

`测试用例单独保存，可以放进 Git。对话记录和临时代码不是用例。`

`当前停在阶段 1。执行器、用例格式和 e2e-aware run 已经能`跑手写 JSON。文档生成、审核页、源码索引、失败分类都还没做。上一阶段的验收没过，不开始依赖它的下一阶段。

## 现在能跑的命令

`e2e-aware run --case <用例.json 或目录>` 执行审核通过的用例。不打开页面，结果写到 `.e2e-aware/`。全部通过时退出码为 0，否则为 1。

在仓库里可以直接跑：

```bash
pnpm e2e-aware run --case cases/login.json --base-url http://localhost:3000
```

要在任意目录使用 `e2e-aware`，先注册命令。卸载后这个命令就没了。

```bash
pnpm install
pnpm uninstall
```

常用参数：`--data-dir`、`--storage-state`、`--timeout`、`--file <id>=<path>`、`--headed`、`--ignore-https-errors`。

`e2e-aware ui` 还没接上。执行这条命令会提示审核页未接入。

账号、密码、Cookie 从环境变量或本地 secret 文件读取，不进 Git，也不放进模型上下文。

## 阶段 1：执行器

目标是手写一条用例能在本机跑完，每步留下截图，并且分得清工具失败和断言失败。这一阶段不调用模型。

### 已完成

- 用例是 JSON。步骤动作只有 `navigate`、`click`、`fill`、`select`、`upload`、`wait`、`snapshot`。不执行 Playwright 脚本。
- `packages/browser` 提供固定工具：打开页面、快照、点击、填写、选择、上传、等待、截图、断言，以及键盘、弹窗、标签页和日志。定位按 ref、role、label、文本、testId、CSS 取第一个有值的字段。
- `ToolResult.ok` 表示工具有没有做完。`passed` 只在断言里出现。断言不成立时 `ok` 仍为 true。
- 每个用例一个浏览器上下文。超时和取消把 `AbortSignal` 传进 Playwright。进程退出时杀掉浏览器子进程。
- `E2EExecutor` 只跑 `approved` 用例。一步失败就停下，其余步骤标成跳过。执行过程不改用例，能写回的定位放在报告的 `resolved` 里。
- `TestEvaluator` 把结果分成三层：动作有没有做完，这一步断言成不成立，整条用例的目标达没达成。失败说明目前只有动作失败、断言不成立、没有断言、已取消。
- `e2e-aware run` 读取 JSON，把报告写到 `.e2e-aware/reports/`，截图和 DOM 快照写到 `.e2e-aware/artifacts/`。

### 还要做

- 执行记录写入本地 SQLite。现在只有 JSON 报告和磁盘上的截图、快照。
- 验收还没过：对一个真实业务页面，手写一条登录后的流程并跑完。改坏一个选择器或一条断言时，报告要指出哪一步失败，以及是工具失败还是断言失败。浏览器包的测试用的是本地夹具页面。

## 阶段 2：文档到可重复执行

还没开始。要把一份 Markdown 操作手册变成可审核、可重复执行的用例。

- 项目配置：名称、被测地址、登录方式。
- Markdown 解析和切片。PDF、DOCX 以后再补。
- 从文档生成 `draft` 用例，来源记为 `document`，每条记下文档 id 和对应段落。`TestCaseGenerator` 现在只有入口和草稿校验，没有模型和解析器。
- `e2e-aware ui` 提供四块：文档、用例审核、执行过程、报告。审核动作是通过、修改、删除、手写新增。通过后的版本执行时不许改，要改就新开一个版本。
- 测试账号和数据从环境变量或本地 secret 注入。
- 某步第一次走通后，把报告里的 `resolved` 写回该步骤，下次优先复用。
- 验收：拿一份真实操作手册生成用例，人改完并补上账号，同一版本连续跑两次。报告里每步有截图和断言。CI 里失败时退出码非 0。仓库里还没有 CI。

这一阶段不做源码索引，不做失败根因，不做变更影响。

## 阶段 3：源码感知

还没开始。用例要对上某个 commit 的实现，源码补出文档没写的候选场景。

- 克隆或使用本地仓库，按 commit 建索引。索引用单独的 SQLite。优先用 tree-sitter，先锁定一种前端和一种常规 REST 写法。
- 沿路由、页面组件、事件处理、API、后端函数、参数校验和权限查询。
- `CodeReference` 记录仓库、commit、文件、符号和行号。类型已经放在 `packages/e2e/knowledge`，没有索引实现。
- 第二轮生成只追加 `code` 和 `suggested` 用例，不改已经通过的 `document` 用例。追加规则已经写在 `appendCandidateCases`。
- 执行记录带上 commit。报告有 `gitCommitSha` 字段，`e2e-aware run` 还没写入。
- 验收：从「创建订单」这类步骤打开对应的页面组件、API 和后端函数。至少提出缺必填、非法值、无权限三类候选。候选标明来源，未通过的不会被 `run` 执行。

这一阶段不自动改定位器，也不做 git diff 影响分析。

## 阶段 4：失败与变更

还没开始。一次失败要说明原因，一次代码变更要列出该重跑的用例。

- 失败先走规则，规则解释不了再交给模型。规则覆盖：元素找不到，跳回登录页，接口 4xx 或 5xx，超时，控制台错误，前置数据不存在。
- 原因分成 `product_bug`、`test_script`、`environment`、`test_data`、`permission`、`timeout`、`unknown`。模型的分类必须引用截图、网络日志或源码位置，并标成推断。开源版只写成建议，不自动改用例。
- 用本次 diff 里的符号和用例上的 `CodeReference` 求交，列出该重跑的用例。人决定是否执行。
- 可以附带定位修复建议。旧定位失败时，根据新的无障碍树给出一个候选，人确认后写回用例新版本。
- 验收：准备更像脚本错误、环境错误、数据错误、产品缺陷的四类样例，分类与样例一致，且每条都能点开证据。再改一个已被引用的函数，影响列表里出现对应用例，未引用的用例不出现。

## 用例从哪来

三种来源分开存。

- `document`，文档里写明的。阶段 2 开始生成。
- `code`，从源码里的校验、权限、分支推出来的候选。阶段 3 开始生成。
- `suggested`，模型根据经验建议的。阶段 3 开始生成。

源码里的防御性判断先作为候选。例如金额必须大于 0，审核通过之后才进入可执行用例。

## 目录

```text
e2e-aware/
├── apps/
│   └── cli/                 # e2e-aware run，审核页还没接
├── packages/
│   ├── browser/             # Playwright 会话和固定工具
│   ├── e2e/                 # 用例、执行、断言分层、报告
│   ├── core/                # Agent 主循环，还没接到文档生成
│   ├── document/            # Markdown 解析，阶段 2，还没有
│   └── code-knowledge/      # 源码索引，阶段 3，还没有
└── product.md               # 数据结构和验收标准
```

查询接口目前放在 `packages/e2e/knowledge`。使用者项目里的运行数据写到 `.e2e-aware/`，这个目录不提交。

## 开发

使用 pnpm 10。

```bash
pnpm install
pnpm test
```

`pnpm test` 跑 `packages` 和 `apps` 下的 vitest。类型检查：

```bash
pnpm --filter browser typecheck
pnpm --filter e2e typecheck
pnpm --filter core typecheck
pnpm --filter e2e-aware-cli typecheck
```

表结构、工具约定和每阶段的完整验收见 [product.md](product.md)。
