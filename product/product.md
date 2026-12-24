# e2e-aware

源码感知的 E2E 测试工具。开源，默认跑在使用者自己的机器上。

使用者给一份业务操作文档和被测 Web 应用。工具生成结构化测试用例，人审核并补上账号和数据，然后用 Playwright 执行。通过或失败都要留下能核对的证据。仓库接进来之后，用例挂到具体文件和符号上，代码变更时列出该重跑的用例。

测试用例是要留下来的资产。它独立保存、编辑、审核、执行，可以放进 Git。对话记录和临时代码都不是用例本身。

## 怎么用

两条命令。

`e2e-aware ui` 在本机打开审核页。人在这里看文档抽出来的用例，改步骤，补测试账号和数据，看执行过程和报告。

`e2e-aware run` 执行已经审核通过的用例。本地和 CI 都用这条命令。它不打开页面，结束时用退出码表示成败。

页面是 CLI 拉起来的本地服务，数据写在项目目录里。开源版不要求单独部署 API、数据库和对象存储。

账号、密码、Cookie 从环境变量或本地 secret 文件读取，不进 Git，也不放进模型上下文。

## 工作路径

1. 初始化项目。记录被测地址、登录方式和仓库地址。仓库可以后补。
2. 读业务文档。抽出模块、角色、步骤、前置条件、输入和预期结果，生成草稿用例。没有手册时，这一步可以跳过。
3. 查源码。把步骤关联到页面、事件和 API，再补充候选场景。没有手册时，根据源码揣测产品怎么用，并起草用例。这一步从阶段 3 才开始。
4. 人审核。确认、修改、删除或手写用例，补上账号、文件和测试数据。通过后的版本，执行过程中不许改。要改就新开一个版本，再审一次。
5. 执行。每个用例一个独立的 BrowserContext。按步骤调用浏览器工具，做断言，保存截图、网络请求和日志。
6. 出结果。汇总通过、失败、跳过和耗时。失败附上截图和日志。阶段 4 再给原因分类和源码位置。

用例有三种来源，必须分开存。

- `document`，文档里写明的。
- `code`，从源码里的校验、权限、分支推出来的候选。
- `suggested`，模型根据经验建议的。

源码里的防御性判断不能写成已确认的业务需求。例如金额必须大于 0，只能作为候选场景，等审核通过才进入可执行用例。

## 原则

模型负责读文档、起草用例、在规则解释不了时做分析。代码负责浏览器操作、超时、取消、密钥读取和确定性断言。

一次执行绑定用例版本。接了仓库之后，再绑定当时的 Git commit。不用新代码解释旧的执行结果。

通过要有断言结果。失败要有截图、错误和网络日志。源码结论要有文件、符号和行号。模型的判断标成推断。

任务会停下来等人审核、等资源、等浏览器跑完。这些状态写在本地数据库里。进程退出之后可以继续，不靠一个一直挂着的 Promise。

有副作用的步骤，结果不确定时不自动重试。提交、付款、删除都属于这类。

## 第一版不做

- 移动端和桌面端。
- 多个模型角色互相协作。
- 自动改被测业务的源码。
- 对生产环境做写入。
- 分布式执行集群。
- 自动修好所有失败步骤。
- 多用户权限和审计。那是阶段 4 之后、有人需要私有化部署时再加的外壳。

第一版只面对一个 Web 应用、一份 Markdown 操作手册、一个测试账号、一组结构化用例、一个本机 Playwright。登录用账号密码，或事先准备好的 `storageState`。验证码、MFA、企业 SSO 不在第一版里解决。

## 阶段

四个阶段。上一阶段的验收没过，不开始依赖它的下一阶段。

| 阶段 | 目标 |
|---|---|
| 1. 执行器 | 不调用模型。手写的一条用例能在本机跑完，每步留下截图和断言结果。 |
| 2. 文档到可重复执行 | 一份真实操作手册生成用例，人审完后，同一版本能在本机和 CI 里反复跑。 |
| 3. 源码感知 | 用例步骤挂到具体文件和符号，源码推导的场景与文档用例分开。 |
| 4. 失败与变更 | 失败给出带证据的原因分类。一次代码变更列出该重跑的用例。 |

### 阶段 1：执行器

目标是证明执行和证据，而不是证明模型会写测试。

手写一份 JSON 用例，覆盖登录后的一条业务流程。CLI 按步骤执行，结果写入 `.e2e-aware/`。

这一阶段要有：

- 结构化的 `TestStep`，动作用枚举，不执行任意 Playwright 脚本。
- 浏览器工具：打开页面、快照、点击、填写、上传、截图、断言。
- 三层结果：工具有没有执行完，这一步断言是否成立，整条业务目标是否达成。点击成功不等于业务成功。
- 每个用例一个 BrowserContext。超时、取消和进程退出后的清理。
- 本地 SQLite 里的执行记录，磁盘上的截图和 DOM 快照。

不做文档解析，不做审核页，不做仓库索引。

验收：对一个真实页面，手写用例能跑完。人为改坏一个选择器或一条断言时，报告里能看出是哪一步失败，以及工具失败还是断言失败。

### 阶段 2：文档到可重复执行

目标是把一份 Markdown 操作手册变成可审核、可重复执行的用例。

`e2e-aware ui` 提供四块：文档、用例审核、执行过程、报告。

这一阶段要有：

- 项目配置：名称、被测地址、登录方式。
- Markdown 解析和切片。PDF、DOCX 以后再补。
- 从文档生成草稿用例。每条记下文档 id 和对应段落，审核时能点回原文。
- 审核动作：通过、修改、删除、手写新增。状态从 `draft` 到 `approved`。
- 测试账号和数据从环境变量或本地 secret 注入。
- `e2e-aware run` 只跑 `approved` 版本，输出退出码。
- 某步第一次走通后，把成功的定位方式写回该步骤，下次优先复用。

定位顺序：role 加 accessible name，label，文本，test id，CSS，最后才是视觉定位。

断言顺序：Playwright 断言，接口状态，数据库，DOM，视觉对比，最后才是模型判断。模型只处理写不成规则的结果。

不做 CodeGraph，不做失败根因，不做变更影响。

验收：拿一份真实操作手册，生成用例，人改完并补上账号，连续跑两次。两次都针对同一用例版本。报告里每步有截图和断言。CI 里失败时退出码非 0。

### 阶段 3：源码感知

目标是让用例对上某个 commit 的实现。生成用例时接入源码索引。有手册时，用源码补出文档没写的场景。没有手册时，让模型根据代码揣测产品怎么用，并起草用例。

这一阶段要有：

- 克隆或使用本地仓库，按 commit 建索引。索引库用独立的 SQLite，不并进业务库。页面不直接读索引库。
- 沿这条链查询：路由，页面组件，事件处理，API 调用，后端处理函数，参数校验和权限。
- `CodeReference` 记仓库、commit、文件、符号、行号。业务上的关联放在产品自己的库里。
- 生成用例时，模型同时拿到文档切片和当前 commit 的源码上下文。有手册时，先保留已有的 `document` 用例，再追加手册没写的场景。
- 没有手册时，不要求先导入文档。模型根据路由、页面、表单、接口、校验和权限起草用例。
- 从源码推出来的用例来源是 `code` 或 `suggested`，状态是 `draft`，并带上对应的 `CodeReference`。审核页标明来源，并能点回文件和符号。
- 第二轮生成只追加 `code` 和 `suggested` 用例，不改写已经通过的 `document` 用例。
- 源码里的防御性判断只作为候选。例如金额必须大于 0，不能直接写成已确认需求。
- 执行记录带上 commit。报告里的源码位置对应该次执行的 SHA。

不做自动改定位器，不做 git diff 影响分析。那是阶段 4。

验收分两种输入。有手册时，从「创建订单」这类步骤能打开对应的页面组件、API 和后端函数，并至少提出缺必填、非法值、无权限三类候选。没有手册时，只根据同一套演示代码也能生成候选草稿。两种结果都在审核页标明来源，未通过的不会被 `run` 执行。

### 阶段 4：失败与变更

目标是一次失败能说明原因，一次代码变更能列出受影响的用例。

失败先走规则，规则解释不了再交给模型。规则覆盖：元素找不到，跳回登录页，接口 4xx 或 5xx，超时，控制台错误，前置数据不存在。

原因分成这几类：

1. `product_bug`，产品缺陷。
2. `test_script`，用例或定位写错。
3. `environment`，环境不可用。
4. `test_data`，账号或数据不对。
5. `permission`，权限不够。
6. `timeout`，超时。
7. `unknown`，证据不够，不下结论。

模型给出的分类必须引用截图、网络日志或源码位置，并标成推断。开源版把分类写成建议，不自动当成定论，也不据此自动改用例。

变更分析用本次 diff 里的符号和用例上的 `CodeReference` 求交，列出该重跑的用例。人决定是否执行。

这一阶段可以附带定位修复建议：旧定位失败时，根据新的无障碍树给出一个候选定位，人确认后写回用例新版本。

验收：准备四类失败样例，分别更像脚本错误、环境错误、数据错误和产品缺陷。报告分类与样例一致，且每条都能点开证据。再改一个已被引用的函数，影响列表里出现对应用例，未引用的用例不出现。

## 系统分成四块

CLI 解析命令，读配置，投递任务，最后打印结果和退出码。

本地 UI 只做审核、观看执行和阅读报告。它调用本机核心库，不直接碰浏览器进程。

核心库处理用例、状态、文档和报告。执行时通过浏览器工具操作 Playwright。模型通过一个适配层调用，业务代码不绑定某一家模型。

存储分两处。业务数据进项目下的 SQLite。截图、快照、下载文件进 `.e2e-aware/artifacts/`。

阶段 1 和 2 不引入 Redis、PostgreSQL、消息队列和 Docker 集群。浏览器由本机 Playwright 启动。阶段 3 的代码索引是单独的 SQLite 文件。

## 目录

```text
e2e-aware/
├── apps/
│   ├── cli/                 # e2e-aware ui | run
│   └── ui/                  # 本地审核和报告页面
├── packages/
│   ├── core/                # 用例、状态、生成、报告
│   ├── store/               # SQLite
│   ├── browser/             # Playwright 工具和定位
│   ├── document/            # Markdown 解析，阶段 2
│   └── code-knowledge/      # 源码索引，阶段 3
└── .e2e-aware/              # 使用者项目里的数据，不提交密钥
```

`packages/core` 在阶段 1 就存在，但生成文档的代码到阶段 2 再加。`code-knowledge` 到阶段 3 再加。不要在第一周拆出独立的 API 进程、Agent 进程和索引进程。

## 数据

业务库用 SQLite。下面这些是阶段 2 结束时要有的表。阶段 1 只需要用例、步骤、执行和产物。

### Project

```ts
interface Project {
  id: string;
  name: string;
  baseUrl: string;
  /** password 或 storageState */
  loginMethod: string;
  repositoryPath?: string;
  createdAt: Date;
  updatedAt: Date;
}
```

### Document

```ts
interface Document {
  id: string;
  projectId: string;
  name: string;
  /** 第一版只有 markdown */
  type: string;
  storagePath: string;
  version: number;
  contentHash: string;
  createdAt: Date;
}
```

### TestCase

```ts
interface TestCase {
  id: string;
  projectId: string;
  name: string;
  description: string;
  status: "draft" | "approved" | "deprecated";
  version: number;
  /** document、code、suggested 三种，审核页要显示 */
  origin: "document" | "code" | "suggested";
  sourceDocumentIds: string[];
  codeReferences: CodeReference[];
  preconditions: Precondition[];
  testDataRequirements: TestDataRequirement[];
  steps: TestStep[];
  assertions: Assertion[];
  createdAt: Date;
  updatedAt: Date;
}
```

### TestStep

```ts
interface TestStep {
  id: string;
  description: string;
  action: {
    type: "navigate" | "click" | "fill" | "select" | "upload" | "wait";
    target?: LocatorTarget;
    value?: unknown;
  };
  expectedResult: string;
  assertions: Assertion[];
}
```

### TestExecution

```ts
interface TestExecution {
  id: string;
  projectId: string;
  testCaseId: string;
  testCaseVersion: number;
  /** 阶段 3 起必填，对应本次索引的代码版本 */
  gitCommitSha?: string;
  status: "pending" | "running" | "passed" | "failed" | "cancelled";
  startedAt?: Date;
  completedAt?: Date;
  duration?: number;
}
```

### StepExecution

```ts
interface StepExecution {
  id: string;
  executionId: string;
  stepId: string;
  status: "pending" | "running" | "passed" | "failed" | "uncertain" | "skipped";
  /** 工具是否把动作做完 */
  toolResult?: unknown;
  /** 这一步的断言是否成立 */
  evaluationResult?: unknown;
  screenshotPath?: string;
  domSnapshotPath?: string;
  error?: string;
  duration?: number;
}
```

### CodeReference

阶段 3 使用。

```ts
interface CodeReference {
  repositoryId: string;
  commitSha: string;
  filePath: string;
  symbolName?: string;
  startLine?: number;
  endLine?: number;
}
```

另外保留任务状态，供审核和执行中断后恢复。

```text
generating → waiting_review → waiting_resources → ready → running → completed
```

`waiting_review` 和 `waiting_resources` 时进程可以退出。人在页面上完成后，再次执行命令从当前状态继续。

## 浏览器工具

模型不直接写 Playwright 代码。执行器只调用这些工具。

```ts
interface BrowserTools {
  navigate(url: string): Promise<ToolResult>;
  snapshot(): Promise<ToolResult>;
  click(target: LocatorTarget): Promise<ToolResult>;
  fill(target: LocatorTarget, value: string): Promise<ToolResult>;
  upload(target: LocatorTarget, fileId: string): Promise<ToolResult>;
  screenshot(): Promise<ToolResult>;
  assert(assertion: Assertion): Promise<ToolResult>;
}
```

工具调用要做参数校验、超时和取消。超时要用 AbortController 停掉底层操作。只给 Promise 加超时不够，浏览器进程可能还在跑。

失败时的顺序：

```text
工具执行 → 步骤断言 → 通过则下一步
                    → 失败则记录证据并结束该用例
```

阶段 4 才在失败之后做原因分类。阶段 1 和 2 只要把工具结果和断言结果分开写清楚。

## 源码查询

阶段 3 的 `code-knowledge` 提供这些能力。调用方是核心库，页面不直接读索引库。

```ts
interface CodeKnowledgeService {
  indexRepository(input: {
    projectId: string;
    repoPath: string;
    commitSha: string;
  }): Promise<void>;

  searchSymbols(query: string): Promise<CodeSymbol[]>;
  getCallers(symbolId: string): Promise<CodeSymbol[]>;
  getCallees(symbolId: string): Promise<CodeSymbol[]>;
  getImpactRadius(symbolId: string, depth: number): Promise<CodeSymbol[]>;
  getSourceContext(query: string): Promise<CodeContext>;
}
```

优先用 tree-sitter 做单仓库、单一前端栈的索引。生成用例时，核心库按当前 commit 取出路由、页面、接口、校验和权限，交给模型。试点锁定一种前端和一种常规 REST 写法。微前端、跨仓库微服务、大量动态表单不在阶段 3 的验收范围内。

## 技术选择

阶段 1 和 2 用这些：

- TypeScript
- CLI
- Vue 3 加 Vite，只给本地审核页
- SQLite
- Playwright
- 一个模型适配层，阶段 2 开始调用

阶段 3 加 tree-sitter。阶段 4 仍跑在本机，不因为要做失败分析就换成服务端架构。

有团队需要多人同时用、密钥托管和权限时，再把 `packages/core` 包进一个 API。那一层不改变用例格式和 `e2e-aware run` 的行为。

## 做完阶段 4 之后

使用者打开本地页面，指定一个业务模块和要验证的操作。工具读取已有文档和当前 commit 的源码，找到页面、组件和 API，生成文档用例和候选用例。人确认并补上数据后，Playwright 执行。报告里有每步断言、失败证据、原因建议和对应源码。通过审核的用例留在仓库里，下次代码变更时列出该重跑的部分。
