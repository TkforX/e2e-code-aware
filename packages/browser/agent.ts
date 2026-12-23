import { z } from "zod";
import type { BrowserSession } from "./session.ts";
import { failure, issueMessage } from "./runtime/execute.ts";
import {
  assertionSchema,
  clickOptionsSchema,
  dialogActionSchema,
  locatorTargetSchema,
  logQuerySchema,
  screenshotOptionsSchema,
  scrollActionSchema,
  selectValueSchema,
  tabsActionSchema,
  waitConditionSchema,
  type ToolResult,
} from "./types.ts";

/**
 * 模型只能通过这些工具操作页面。这里没有 evaluate，也不接受一段 Playwright 脚本。
 * 已经审核过的步骤由执行器直接调用 session.tools，不经过这一层。
 */
export const browserToolNames = [
  "navigate",
  "goBack",
  "goForward",
  "reload",
  "snapshot",
  "click",
  "hover",
  "fill",
  "type",
  "press",
  "check",
  "uncheck",
  "select",
  "upload",
  "expectFile",
  "wait",
  "screenshot",
  "assert",
  "read",
  "scroll",
  "dialog",
  "tabs",
  "console",
  "network",
  "locate",
  "close",
] as const;

export type BrowserToolName = (typeof browserToolNames)[number];

export interface BrowserToolSpec {
  name: BrowserToolName;
  description: string;
  input: z.ZodType;
  run(session: BrowserSession, input: unknown): Promise<ToolResult>;
}

const noInput = z.object({}).strict();

const targetInput = z
  .object({
    target: locatorTargetSchema,
  })
  .strict();

const browserToolSpecs: readonly BrowserToolSpec[] = [
  spec(
    "navigate",
    "打开地址。可以是绝对地址，也可以是相对 baseURL 的路径。HTTP 错误页也算打开完成，状态码在 status 里，连不上才失败。打开后旧的 ref 失效。",
    z.object({ url: z.string().min(1, "地址不能为空").describe("要打开的地址") }).strict(),
    (session, input) => session.tools.navigate(input.url),
  ),
  spec("goBack", "浏览器后退。没有历史记录时失败，旧的 ref 失效。", noInput, (session) => session.tools.goBack()),
  spec("goForward", "浏览器前进。没有记录时失败，旧的 ref 失效。", noInput, (session) => session.tools.goForward()),
  spec("reload", "重新加载当前页。旧的 ref 失效。", noInput, (session) => session.tools.reload()),
  spec(
    "snapshot",
    "读取当前页的无障碍树。每个可操作元素带 ref，例如 [ref=e12]。接下来的 click、fill、press 优先用这次的 ref，不要自己写 CSS。再次 snapshot、跳转或切换标签页后，旧 ref 失效。",
    noInput,
    (session) => session.tools.snapshot(),
  ),
  spec(
    "click",
    "点击元素。target.ref 用最近一次 snapshot 里的 ref。button 默认左键。clickCount 为 2 时双击。成功时 resolved 是可写回用例的定位。",
    clickOptionsSchema.extend({ target: locatorTargetSchema }).strict(),
    (session, input) => session.tools.click(input.target, { button: input.button, clickCount: input.clickCount }),
  ),
  spec(
    "hover",
    "把指针移到元素上，用来展开悬停后才出现的菜单。",
    targetInput,
    (session, input) => session.tools.hover(input.target),
  ),
  spec(
    "fill",
    "清空输入框后再写入。适合普通文本框，不会逐键触发键盘事件。要逐键输入时用 type。空字符串表示清空。",
    z.object({ target: locatorTargetSchema, value: z.string().describe("替换后的全部内容") }).strict(),
    (session, input) => session.tools.fill(input.target, input.value),
  ),
  spec(
    "type",
    "在元素上逐键输入，不清空原有内容。普通输入框优先用 fill。适合只会响应按键的输入框。",
    z.object({ target: locatorTargetSchema, value: z.string().min(1, "输入内容不能为空") }).strict(),
    (session, input) => session.tools.type(input.target, input.value),
  ),
  spec(
    "press",
    "按下键盘。有 target 时先聚焦该元素。key 示例：Enter、Tab、ArrowDown、Control+A。",
    z
      .object({
        key: z.string().min(1, "按键不能为空"),
        target: locatorTargetSchema.optional(),
      })
      .strict(),
    (session, input) => session.tools.press(input.key, input.target),
  ),
  spec("check", "勾选 checkbox 或 radio。已经勾选时也算成功。", targetInput, (session, input) =>
    session.tools.check(input.target),
  ),
  spec("uncheck", "取消勾选 checkbox。", targetInput, (session, input) => session.tools.uncheck(input.target)),
  spec(
    "select",
    "选择下拉框。value 是 option 的 value，不是页面上看到的文字，除非两者相同。多选传字符串数组。",
    z.object({ target: locatorTargetSchema, value: selectValueSchema }).strict(),
    (session, input) => session.tools.select(input.target, input.value),
  ),
  spec(
    "upload",
    "把本地文件设到 file input。target 指向 input，不要求它可见。filePath 是本机路径，文件 id 要先由执行器换成路径。页面会弹出系统文件框时，改用 expectFile，并且先登记再点击。",
    z.object({ target: locatorTargetSchema, filePath: z.string().min(1, "文件路径不能为空") }).strict(),
    (session, input) => session.tools.upload(input.target, input.filePath),
  ),
  spec(
    "expectFile",
    "登记下一次系统文件框要选的本地文件。必须在点击上传按钮之前调用。页面里已经有 file input 时，直接用 upload。",
    z.object({ filePath: z.string().min(1, "文件路径不能为空") }).strict(),
    (session, input) => session.tools.expectFile(input.filePath),
  ),
  spec(
    "wait",
    "等待一段时间、某个元素可见，或地址里出现一段文本。能写成 assert 时不要用固定等待。timeout 的 ms 最大 60000。",
    waitConditionSchema,
    (session, input) => session.tools.wait(input),
  ),
  spec(
    "screenshot",
    "截取当前视口并写成 png。fullPage 为 true 时截整页。结果里的 path 是文件路径。",
    screenshotOptionsSchema.strict(),
    (session, input) => session.tools.screenshot(input),
  ),
  spec(
    "assert",
    "检查页面是否满足预期。ok 为 true 只表示检查做完了，passed 才表示条件成立。条件不成立不会变成工具失败。type 可以是 url、title、visible、hidden、text、value、checked、api、database、dom、visual、model。url 缺省按包含匹配。model 只在前面几类写不成规则时使用。",
    assertionSchema,
    (session, input) => session.tools.assert(input),
  ),
  spec(
    "read",
    "读取一个元素的文本、输入框的值和勾选状态。要看整页结构用 snapshot。",
    targetInput,
    (session, input) => session.tools.read(input.target),
  ),
  spec(
    "scroll",
    "intoView 把元素滚进视口。wheel 按方向滚动页面，amount 是像素，缺省 480。",
    scrollActionSchema,
    (session, input) => session.tools.scroll(input),
  ),
  spec(
    "dialog",
    "登记下一个 alert、confirm 或 prompt。必须在触发弹窗的操作之前调用。不登记时弹窗会被关掉。prompt 的输入放在 promptText。弹窗文案记在 console 里，type 为 dialog。",
    dialogActionSchema.strict(),
    (session, input) => session.tools.dialog(input),
  ),
  spec(
    "tabs",
    "列出、切换、关闭或新建标签页。index 从 0 开始。切换后要重新 snapshot。不能关掉最后一个标签页。",
    tabsActionSchema,
    (session, input) => session.tools.tabs(input),
  ),
  spec(
    "console",
    "读取最近的控制台消息和弹窗文案。limit 缺省 30，最大 200。",
    logQuerySchema.strict(),
    (session, input) => session.tools.console(input),
  ),
  spec(
    "network",
    "读取最近的网络请求，包含状态码和失败原因，没有响应体。limit 缺省 30，最大 200。",
    logQuerySchema.strict(),
    (session, input) => session.tools.network(input),
  ),
  spec(
    "locate",
    "把 snapshot 里的 ref 换成可写回用例的 role、label、text、testId 或 css。不点击页面。操作成功时，结果里的 resolved 也是这个定位。",
    targetInput,
    (session, input) => session.tools.locate(input.target),
  ),
  spec("close", "关闭这次浏览器会话。", noInput, async (session) => {
    const started = Date.now();
    await session.close();
    return { ok: true, durationMs: Date.now() - started };
  }),
];

export function listBrowserTools(): Array<{
  name: BrowserToolName;
  description: string;
  parameters: Record<string, unknown>;
}> {
  return browserToolSpecs.map((item) => ({
    name: item.name,
    description: item.description,
    parameters: item.input.toJSONSchema() as Record<string, unknown>,
  }));
}

const toolsByName = new Map(browserToolSpecs.map((item) => [item.name, item]));

export async function callBrowserTool(
  session: BrowserSession,
  name: string,
  input?: unknown,
): Promise<ToolResult> {
  if (typeof name !== "string") return failure("没有这个工具");
  const tool = toolsByName.get(name as BrowserToolName);
  if (!tool) return failure(`没有这个工具：${name}`);
  const parsed = tool.input.safeParse(input ?? {});
  if (!parsed.success) return failure(issueMessage(parsed.error));
  return tool.run(session, parsed.data);
}

function spec<T>(
  name: BrowserToolName,
  description: string,
  input: z.ZodType<T>,
  run: (session: BrowserSession, input: T) => Promise<ToolResult>,
): BrowserToolSpec {
  return {
    name,
    description,
    input,
    run: (session, value) => run(session, value as T),
  };
}
