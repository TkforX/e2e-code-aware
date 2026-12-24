# e2e-aware

跑在本机的 E2E Agent。用户给出业务需求和操作文档，Agent 分析需求和项目源码，生成可以给人审核的测试用例，再用 Playwright 执行，最后根据证据说明结果。开源，默认不单独部署服务。

一次完整的使用是这样：

1. 准备一份业务操作文档，以及要测的 Web 应用。仓库可以后补。
2. Agent 从文档抽出步骤和预期，生成草稿用例。接上源码之后，再补出文档没写的校验、权限和分支。
3. 人审核。可以修改、删除或手写用例，补上账号和测试数据。确认后的版本才能执行，执行过程中不许改。
4. 按步骤用浏览器执行。每个用例一个独立的浏览器上下文。
5. 留下可核对的证据。通过要有断言结果，失败要有截图、错误和网络日志。代码变更时列出该重跑的用例。

测试用例单独保存，可以放进 Git。对话记录和临时代码不是用例。真实账号、密码、Cookie 不进 Git，也不放进模型上下文。演示页的账号只给 `mock/` 用。

## 它负责的五件事

- **生成用例。** 从业务文档生成步骤，再从源码补出文档没写的场景。没有手册时，也可以根据源码揣测产品怎么用并起草用例。几种结果分开存，源码里的防御性判断先作为候选，审核通过才执行。
- **人工审核。** 人确认、修改、删除或手写用例，并补上账号、文件和测试数据。要改已通过的版本，就新开一个版本再审一次。
- **自动执行。** 用一组固定的浏览器工具操作页面，不让模型写 Playwright 脚本。
- **结果分析。** 说明失败更像产品缺陷、用例写错、环境、数据、权限还是超时，并附上证据。结论是建议，不自动改用例。
- **代码感知。** 把用例挂到具体文件和符号。一次代码变更列出受影响的用例，人决定是否重跑。

这五件事分四个阶段做。上一阶段的验收没过，不开始依赖它的下一阶段。阶段 1 和阶段 2 的验收已经对着演示页做过。阶段 3 和阶段 4 还没开始。

| 阶段 | 对应能力 | 状态 |
|---|---|---|
| 1. 执行器 | 自动执行，并留下证据 | 已完成 |
| 2. 文档到可重复执行 | 从文档生成用例，人工审核 | 已完成 |
| 3. 源码感知 | 代码感知，并从源码补充或起草用例 | 未开始 |
| 4. 失败与变更 | 结果分析，以及变更后该重跑哪些用例 | 未开始 |

## 阶段 1 已完成

这一阶段不调用模型。目标是手写一条用例能在本机跑完，每步留下截图，并且分得清工具失败和断言失败。

- 用例是 JSON。步骤动作只有打开页面、点击、填写、选择、上传、等待、快照。
- 浏览器工具已经接上 Playwright。定位按 ref、role、label、文本、testId、CSS、视觉模板取第一个有值的字段。
- 结果分成三层：这一步动作有没有做完，断言成不成立，整条用例的目标达没达成。
- 每个用例单独开一个浏览器上下文。超时、取消和进程退出都会停掉浏览器。
- `e2e-aware run` 只执行审核通过的用例。报告写到 `.e2e-aware/reports/`，截图和 DOM 快照写到 `.e2e-aware/artifacts/`，执行记录写到 `.e2e-aware/e2e.sqlite`。全部通过时退出码为 0，否则为 1。
- 库里只记用例身份、步骤说明、执行结果和产物路径。填写值和密码留在用例文件里，不进 SQLite。
- 失败时命令行会写出是哪一步，以及是动作没做完还是断言不成立。
- `mock/` 是本地演示页：登录、首页、创建订单。演示账号是 `tester`，密码是 `mock-password`，只存在这些页面里。
- `cases/acceptance/` 里有两条故意失败的用例：`broken-selector.json` 点击不存在的按钮，`broken-assertion.json` 断言一段不会出现的文本。

两条失败用例跑过：选择器写错停在 `click`，命令行写「动作没做完」；断言写错停在 `submit`，命令行写「断言不成立」。报告里前者 `actionOk` 为 false，后者 `actionOk` 为 true 且 `assertionPassed` 为 false。

## 阶段 2 已完成

这一阶段把 Markdown 操作手册变成可审核、可重复执行的用例。

- `e2e-aware init` 记下项目名称、被测地址和登录方式。
- `e2e-aware import` 导入 Markdown，并按段落切开。
- `e2e-aware generate` 从已导入的手册生成草稿。需要 `E2E_MODEL_URL` 和 `E2E_MODEL_KEY`。生成失败时不写出半成品。
- `e2e-aware ui` 打开本机审核页。页面是 `apps/ui` 里的 Vue 工程，包含文档、用例审核、执行过程和报告。
- 审核动作是通过、修改、删除、手写新增。已通过的用例要改时，会开出下一版草稿。
- 密码写成 `$secret:E2E_PASSWORD` 或 `$secret:E2E_WRONG_PASSWORD`，执行前从环境变量或 `.e2e-aware/secrets.json` 读取。
- 定位按 ref、role、label、文本、testId、CSS、视觉模板取第一个有值的字段。`visual` 是模板图片路径，只在前面几项都没有时使用。
- 断言按这个顺序使用：Playwright 的 url、title、visible、hidden、text、value、checked，然后是接口状态 `api`、数据库 `database`、DOM `dom`、视觉对比 `visual`，最后才是模型判断 `model`。模型判断只处理前面几类写不成规则的结果，并且要配置模型。
- 某步跑通后，把成功的定位写回该步骤。版本和审核状态不变。

验收用 `mock/manual.md` 生成了 `cases/login-success.json`、`cases/login-failure.json`、`cases/create-order.json`。审核时把「创建订单」改成链接，把提交按钮改成「提交订单」，并给填写密码的步骤补上了值断言。通过后三条都是版本 1，各连续跑了两次。每步有截图和断言。`.github/workflows/ci.yml` 会再跑这三条，并确认故意写错的断言退出码非 0。

## 阶段 3 要做

让用例对上某个 commit 的实现。生成时接入源码索引。有手册时补出文档没写的场景。没有手册时，根据代码揣测产品怎么用并起草用例。

- 按 commit 为仓库建索引，索引用单独的 SQLite。先覆盖一种前端和一种常规 REST 写法。
- 从路由查到页面组件、事件处理、API、后端函数、参数校验和权限。
- 生成时把文档切片和当前 commit 的源码上下文一起交给模型。没有手册时，不要求先导入文档。
- 从源码推出来的用例来源是 `code` 或 `suggested`，先是草稿，并记下仓库、commit、文件、符号和行号。
- 这一轮只追加源码推导的用例和模型建议的用例，不改已经通过的文档用例。
- 源码里的防御性判断只作为候选，审核通过才执行。
- 每次执行记下当时的 Git commit，报告里的源码位置对应该次 SHA。
- 验收分两种：有手册时，从「创建订单」这类步骤打开对应的页面组件、API 和后端函数，并至少提出缺必填、非法值、无权限三类候选。没有手册时，只根据同一套演示代码也能生成候选草稿。未通过审核的候选不会被执行。

## 阶段 4 要做

一次失败要说明原因，一次代码变更要列出该重跑的用例。

- 先用规则判断：元素找不到、跳回登录页、接口 4xx 或 5xx、超时、控制台错误、前置数据不存在。规则解释不了再交给模型。
- 原因分成产品缺陷、用例或定位写错、环境不可用、账号或数据不对、权限不够、超时、证据不足。模型给出的分类必须引用截图、网络日志或源码位置，并标成推断。
- 用本次代码 diff 和用例上的源码位置求交，列出该重跑的用例。人决定是否执行。
- 旧定位失败时，可以根据新的页面结构给出一个候选定位。人确认后写回用例的新版本。
- 验收准备四类失败样例，分别更像脚本错误、环境错误、数据错误和产品缺陷。分类要和样例一致，而且每条都能点开证据。

## 现在怎么跑

先写下项目并导入手册：

```bash
pnpm e2e-aware init --name 北辰订单台 --base-url http://127.0.0.1:4173 --login-method password
pnpm e2e-aware import --doc mock/manual.md
```

生成草稿和打开审核页之前，先在项目根目录写下 `.env`。缺地址或密钥时，`generate` 和 `ui` 都不会启动。

```bash
cp .env.example .env
# 填上 E2E_MODEL_URL、E2E_MODEL_KEY、E2E_PASSWORD、E2E_WRONG_PASSWORD
pnpm e2e-aware generate
pnpm e2e-aware ui
```

`E2E_MODEL_URL` 是 OpenAI 兼容接口的基础地址，例如 `https://api.openai.com/v1`。`E2E_MODEL_NAME` 不写时用 `gpt-4o-mini`。

审核页在 `http://127.0.0.1:4177`。通过后的用例可以执行。演示页的正确密码放在 `E2E_PASSWORD`，错误密码用例用 `E2E_WRONG_PASSWORD`。这两个值不要写进用例文件。

也可以直接跑已经通过的 JSON 用例。先把演示页开起来：

```bash
pnpm install
python3 -m http.server 4173 --directory mock
```

另开一个终端：

```bash
E2E_PASSWORD=mock-password E2E_WRONG_PASSWORD=wrong-password pnpm e2e-aware run --case cases --base-url http://127.0.0.1:4173
```

`--case` 也可以指向单个 JSON。`--case cases` 只读这一层目录里的 json，不会跑进 `cases/acceptance/`。验收那两条单独跑：

```bash
E2E_PASSWORD=mock-password pnpm e2e-aware run --case cases/acceptance --base-url http://127.0.0.1:4173
```

这两条预期失败，退出码为 1。

`pnpm install` 装好依赖后会注册全局命令 `e2e-aware`，之后在任意目录都能用。卸掉这条命令用 `pnpm run uninstall`。

常用参数有 `--data-dir`、`--storage-state`、`--timeout`、`--file <id>=<path>`、`--headed`、`--ignore-https-errors`。

推送到 GitHub 后，CI 会跑单测和演示用例。数据结构和每阶段的验收标准见 [product.md](product.md)。

## 开发环境

- Node.js 25。
- pnpm 10.4.1。
- TypeScript 6.0.3。
- Playwright 1.66.0。浏览器测试只启动 Chromium。

```bash
pnpm install
pnpm --filter browser exec playwright install chromium
pnpm test
```
