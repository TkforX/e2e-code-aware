import { z } from "zod";

/**
 * 定位按这个顺序取第一个有值的字段：ref、role、label、text、testId、css、visual。
 * ref 只对最近一次 ai 快照有效。要写回用例时用工具结果里的 resolved，那里没有 ref。
 * visual 是模板图片路径，只在前面几项都没有时使用。
 */
export const locatorTargetSchema = z
  .object({
    ref: z
      .string()
      .regex(/^(?:f\d+)?e\d+$/, "ref 形如 e12 或 f1e3")
      .optional()
      .describe("最近一次 snapshot 给出的 ref，例如 e12。过期就重新 snapshot"),
    role: z.string().min(1).optional().describe("ARIA role，例如 button、textbox、link、checkbox"),
    name: z.string().min(1).optional().describe("可访问名称。只和 role 一起用，按包含匹配"),
    label: z.string().min(1).optional().describe("表单 label 或 aria-label 的文本"),
    text: z.string().min(1).optional().describe("元素上的文本"),
    testId: z.string().min(1).optional().describe("data-testid"),
    css: z.string().min(1).optional().describe("CSS 选择器。前面几项都能用时不要用它"),
    visual: z.string().min(1).optional().describe("模板图片路径。前面几项都没有时，按截图匹配这块区域"),
  })
  .superRefine((value, context) => {
    if (!value.ref && value.name && !value.role) {
      context.addIssue("name 需要和 role 一起使用");
    }
    if (!value.ref && !value.role && !value.label && !value.text && !value.testId && !value.css && !value.visual) {
      context.addIssue("定位至少要提供 ref、role、label、text、testId、css、visual 中的一项");
    }
  });

export type LocatorTarget = z.infer<typeof locatorTargetSchema>;

export const selectValueSchema = z.union([
  z.string().min(1, "选项值必须是非空字符串"),
  z.array(z.string().min(1, "选项值必须是非空字符串")).min(1, "选项值必须是非空字符串"),
]);

export const clickOptionsSchema = z.object({
  button: z.enum(["left", "right", "middle"]).optional().describe("默认左键"),
  clickCount: z.union([z.literal(1), z.literal(2)]).optional().describe("2 表示双击"),
});

export type ClickOptions = z.infer<typeof clickOptionsSchema>;

export const screenshotOptionsSchema = z.object({
  fullPage: z.boolean().optional(),
});

export type ScreenshotOptions = z.infer<typeof screenshotOptionsSchema>;

export const logQuerySchema = z.object({
  limit: z.number().int().positive().max(200).optional(),
});

export type LogQuery = z.infer<typeof logQuerySchema>;

export const assertionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("url"),
    expected: z.string().min(1),
    /** 缺省按包含匹配，手写用例不用写完整地址 */
    match: z.enum(["exact", "contains"]).optional(),
  }),
  z.object({
    type: z.literal("title"),
    expected: z.string().min(1),
  }),
  z.object({
    type: z.literal("visible"),
    target: locatorTargetSchema,
  }),
  z.object({
    type: z.literal("hidden"),
    target: locatorTargetSchema,
  }),
  z.object({
    type: z.literal("text"),
    expected: z.string().min(1),
    target: locatorTargetSchema.optional(),
  }),
  z.object({
    type: z.literal("value"),
    expected: z.string(),
    target: locatorTargetSchema,
  }),
  z.object({
    type: z.literal("checked"),
    expected: z.boolean(),
    target: locatorTargetSchema,
  }),
  z.object({
    type: z.literal("api"),
    url: z.string().min(1),
    status: z.number().int().positive(),
    method: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal("database"),
    sql: z.string().min(1),
    expected: z.string(),
    file: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal("dom"),
    expected: z.string().min(1),
    target: locatorTargetSchema.optional(),
  }),
  z.object({
    type: z.literal("visual"),
    expected: z.string().min(1),
    target: locatorTargetSchema.optional(),
  }),
  z.object({
    type: z.literal("model"),
    expected: z.string().min(1),
  }),
]);

export type Assertion = z.infer<typeof assertionSchema>;

export const waitConditionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("timeout"),
    ms: z.number().int().positive().max(60_000),
  }),
  z.object({
    type: z.literal("visible"),
    target: locatorTargetSchema,
  }),
  z.object({
    type: z.literal("url"),
    expected: z.string().min(1),
  }),
]);

export type WaitCondition = z.infer<typeof waitConditionSchema>;

export const scrollActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("intoView"),
    target: locatorTargetSchema,
  }),
  z.object({
    type: z.literal("wheel"),
    direction: z.enum(["up", "down"]),
    amount: z.number().int().positive().max(4_000).optional(),
  }),
]);

export type ScrollAction = z.infer<typeof scrollActionSchema>;

export const dialogActionSchema = z.object({
  action: z.enum(["accept", "dismiss"]),
  promptText: z.string().optional(),
});

export type DialogAction = z.infer<typeof dialogActionSchema>;

export const tabsActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("list") }),
  z.object({
    action: z.literal("select"),
    index: z.number().int().nonnegative(),
  }),
  z.object({
    action: z.literal("close"),
    index: z.number().int().nonnegative().optional(),
  }),
  z.object({
    action: z.literal("new"),
    url: z.string().min(1).optional(),
  }),
]);

export type TabsAction = z.infer<typeof tabsActionSchema>;

/**
 * ok 表示这次调用有没有做完。
 * passed 只在 assert 里出现，表示条件成不成立。
 * 点击成功时 ok 为 true，且没有 passed。断言不成立时 ok 仍为 true，passed 为 false。
 * resolved 是这次能写回用例的定位，不含 ref。
 */
export interface ToolResult<T = unknown> {
  ok: boolean;
  passed?: boolean;
  error?: string;
  /** 只读，好让失败结果 ToolResult<never> 能赋给任意成功类型。 */
  readonly data?: T;
  durationMs: number;
  resolved?: LocatorTarget;
}

export interface NavigateData {
  url: string;
  /** 连接失败没有状态码。HTTP 错误页仍算打开完成，状态码交给断言判断。 */
  status: number | null;
}

export interface SnapshotData {
  url: string;
  title: string;
  /** ai 模式的无障碍树，元素带 [ref=e12] */
  aria: string;
  path: string;
}

export interface ScreenshotData {
  path: string;
}

export interface ReadData {
  text: string | null;
  value: string | null;
  checked: boolean | null;
}

export interface NetworkEntry {
  url: string;
  method: string;
  resourceType: string;
  status?: number;
  error?: string;
}

export interface ConsoleEntry {
  type: string;
  text: string;
  url: string;
}

export interface PageInfo {
  index: number;
  url: string;
  title: string;
  active: boolean;
}

export interface BrowserTools {
  navigate(url: string): Promise<ToolResult<NavigateData>>;
  goBack(): Promise<ToolResult<NavigateData>>;
  goForward(): Promise<ToolResult<NavigateData>>;
  reload(): Promise<ToolResult<NavigateData>>;
  snapshot(): Promise<ToolResult<SnapshotData>>;
  click(target: LocatorTarget, options?: ClickOptions): Promise<ToolResult>;
  hover(target: LocatorTarget): Promise<ToolResult>;
  fill(target: LocatorTarget, value: string): Promise<ToolResult>;
  /** 逐键输入，不清空。普通输入框用 fill。 */
  type(target: LocatorTarget, value: string): Promise<ToolResult>;
  press(key: string, target?: LocatorTarget): Promise<ToolResult>;
  check(target: LocatorTarget): Promise<ToolResult>;
  uncheck(target: LocatorTarget): Promise<ToolResult>;
  select(target: LocatorTarget, value: string | readonly string[]): Promise<ToolResult>;
  /** filePath 是本地文件。资源 id 到路径的转换由执行器做。 */
  upload(target: LocatorTarget, filePath: string): Promise<ToolResult>;
  /** 下一次文件选择框打开时选中这个本地文件。要在点击上传按钮之前调用。 */
  expectFile(filePath: string): Promise<ToolResult<{ armed: true }>>;
  wait(condition: WaitCondition): Promise<ToolResult>;
  screenshot(options?: ScreenshotOptions): Promise<ToolResult<ScreenshotData>>;
  assert(assertion: Assertion): Promise<ToolResult>;
  read(target: LocatorTarget): Promise<ToolResult<ReadData>>;
  scroll(action: ScrollAction): Promise<ToolResult>;
  /** 登记下一个原生弹窗。要在触发它的操作之前调用。 */
  dialog(action: DialogAction): Promise<ToolResult<{ armed: true }>>;
  tabs(action: TabsAction): Promise<ToolResult<PageInfo[]>>;
  console(query?: LogQuery): Promise<ToolResult<ConsoleEntry[]>>;
  network(query?: LogQuery): Promise<ToolResult<NetworkEntry[]>>;
  /** 把 ref 换成可写回用例的定位，不操作页面。 */
  locate(target: LocatorTarget): Promise<ToolResult<{ target: LocatorTarget }>>;
}

export const DEFAULT_TIMEOUT_MS = 15_000;
export const NETWORK_LOG_LIMIT = 200;
export const CONSOLE_LOG_LIMIT = 200;
export const LOG_READ_LIMIT = 30;
