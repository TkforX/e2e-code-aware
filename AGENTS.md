# AGENTS.md

`e2e-aware` 是跑在本机的源码感知 E2E 工具。pnpm workspace，包直接跑 TypeScript 源码，没有构建产物。产品边界、阶段和数据结构以 `product.md` 为准。`README.md` 若和代码不一致，以代码和 `product.md` 为准。

当前在阶段 1，只做浏览器执行器。执行记录写入本地 SQLite。不生成用例，不做审核页、文档解析、源码索引和失败分类。上一阶段验收没过，不要提前做依赖它的下一阶段。

## 检查

```bash
pnpm test
pnpm --filter browser typecheck
pnpm --filter browser exec vitest run session.test.ts
pnpm --filter core typecheck
pnpm --filter store typecheck
pnpm --filter e2e-aware-cli typecheck
pnpm --filter e2e-aware-ui typecheck
```

根目录 `pnpm test` 跑 `packages/**/*.{test,spec}.ts`。改 `packages/browser` 后，测试和类型检查都要过。没有 `pnpm build`，也不要为了测试去编 `dist/`。

## 代码放哪

- `packages/browser` 是 Playwright 会话和固定工具。阶段 1 的浏览器执行器在这里。
- `packages/core` 是 Agent 的主循环和调度。它不引用 Playwright，也不绑定某一家模型。浏览器工具由调用方注册进去。
- `packages/e2e` 是用例、执行、判定和报告。不要把浏览器实现放进去。
- `packages/store` 把执行记录写入 `.e2e-aware/e2e.sqlite`。截图和 DOM 快照仍在磁盘上。填写值、密码、Cookie 不进库。
- `apps/cli` 提供 `e2e-aware run` 和 `e2e-aware ui`。`apps/ui` 是 Vue 审核页，由同一条 `ui` 命令提供，不另起前端进程。不要拆出 API 进程、Agent 进程或索引进程。
- 使用者的运行数据写到项目下的 `.e2e-aware/`。密钥、Cookie、账号不进 Git，也不放进模型上下文。

`packages/browser` 内部分工：

- `session.ts` 创建会话，持有浏览器进程、取消信号、网络和控制台日志。
- `tools/` 实现动作。`runtime/execute.ts` 负责超时、取消和 `ToolResult`。
- `agent.ts` 是给模型的工具目录。已经审核过的步骤直接调 `session.tools`，不经过这一层。
- `locator/` 把定位解析成 Playwright Locator，并记下快照 ref。
- `types.ts` 放 zod schema 和对外类型。

新增一个浏览器工具时，四处一起改：`types.ts` 的 `BrowserTools`、`tools/` 里的实现、`tools/index.ts` 的装配、`agent.ts` 的 `browserToolNames` 和对应 spec。模型入参用 strict 的 zod。参数或执行失败返回 `ToolResult`，不要把错误抛出工具边界。

`packages/core` 内部分工：

- LangGraph 是底层运行时，负责图编排、线程内检查点和同进程恢复。
- `graph/` 编主图、节点、路由和工具子图。
- `state/` 是检查点里的状态。模型、工具表和外部知识在 `AgentContext`，不进检查点。
- `memory/` 里短期记忆读检查点，长期记忆经确认后写入 Store。密码、Cookie 不写入。
- `context/` 拼思考上下文。外部知识由业务端口提供，不交给 LangGraph 存。
- `runtime/AgentRuntime.ts` 是对外入口：`start` 和 `resume`。

## 不要破坏的行为

模型不能写 Playwright 脚本。工具集里没有 `evaluate`。不要加 `page.evaluate`，也不要执行调用方传来的代码。

`ToolResult.ok` 表示这次调用有没有做完。`passed` 只在 `assert` 里出现，表示条件成不成立。断言失败时 `ok` 仍为 true，`passed` 为 false。点击成功没有 `passed`。

超时和取消要把 `AbortSignal` 传进 Playwright。只给 Promise 加超时不够，浏览器操作还在跑。进程退出时同步杀掉浏览器子进程，见 `session.ts`。

定位取第一个有值的字段，顺序是 ref、role、label、text、testId、css、visual。`name` 只和 `role` 一起用。ref 只对最近一次 ai 快照有效。导航、再次 snapshot、切换标签页都会让旧 ref 失效。写回用例用结果里的 `resolved`，那里没有 ref。快照必须用 ai 模式，default 快照会让 Playwright 的 ref 失效。

多个元素命中时当成工具失败，文案是「定位到了多个元素，改用快照 ref」。不要关掉 strict mode 去点第一个。

有副作用的步骤，结果不确定时不自动重试。提交、付款、删除都属于这类。

每个用例一个浏览器上下文。现在一次 `createBrowserSession` 就是一次会话。


## Code Quality Principles

### 1. Readability First

- Prioritize readability and maintainability over fewer lines of code.
- Prefer explicit control flow over clever expressions.
- Avoid deeply nested conditions and callbacks.
- Use meaningful names for variables, functions, classes, and types.
- Keep functions focused on a single responsibility.
- Prefer early returns (Guard Clauses) to reduce nesting.
- Avoid unnecessary abstractions and over-engineering.

### 2. Regex and Parsing

- Avoid complex regular expressions when standard APIs or dedicated parsers are available.
- Prefer built-in APIs such as URL, JSON.parse, and Node.js path.
- Never use a single complex regex to handle multiple parsing responsibilities.
- Complex regex must have a descriptive name and an explanation.
- Use AST or dedicated parsers for structured or nested syntax.

### 3. Code Reuse

- Search the existing codebase before implementing new utilities.
- Reuse existing functions, types, and abstractions whenever appropriate.
- Do not duplicate existing business logic.
- Extract shared logic when multiple modules have the same stable behavior.
- Follow the Rule of Three for identifying reusable abstractions.
- Do not create generic utils or helpers without a clear responsibility.
- Avoid premature abstraction.

### 4. Module Boundaries

- Keep business logic separate from infrastructure and orchestration.
- Place domain-specific logic in its corresponding domain package.
- Place browser-specific implementations in the browser package.
- Place generic orchestration and runtime capabilities in core.
- Avoid circular dependencies and unnecessary cross-package coupling.

### 5. Refactoring

- Review generated code after implementation.
- Identify duplicated logic, complex expressions, and unnecessary abstractions.
- Simplify code without changing its behavior.
- Preserve existing public APIs unless explicitly requested.
- Add or update tests when refactoring behavior-sensitive code.
- Avoid unrelated refactoring outside the task scope.

### 6. Mandatory Self-Review

Before completing a task, review:

- Can complex regex be replaced with standard APIs?
- Is any logic duplicated elsewhere?
- Should any shared functionality be extracted?
- Are functions and modules maintaining clear responsibilities?
- Can nested conditions and complex expressions be simplified?
- Are there unnecessary dependencies or abstractions?

Run relevant tests, type checks, and lint checks after changes.
