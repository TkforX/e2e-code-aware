import type { Page } from "playwright";
import type { RefRecord } from "../locator/refs.ts";
import type { ConsoleEntry, DialogAction, NetworkEntry, PageInfo } from "../types.ts";

/** 模型判断页面是否满足一句预期。没有配置时，model 断言算工具失败。 */
export type PageJudge = (input: { expected: string; screenshotPath: string; url: string }) => Promise<boolean>;

/**
 * 工具层看到的会话能力。页面可能切换，所以这里给的是 getPage，不是创建会话时的那一个 Page。
 */
export interface ToolContext {
  getPage(): Page;
  signal: AbortSignal;
  timeoutMs: number;
  isClosed(): boolean;
  nextScreenshotPath(): string;
  nextSnapshotPath(): string;
  /** 只接受 ai 模式快照的文本。default 快照会让 Playwright 的 ref 失效。 */
  replaceRefs(aria: string): void;
  lookupRef(ref: string): RefRecord | undefined;
  /** 文档或标签页换了。丢掉 ref，以及还没用掉的弹窗和文件框登记。 */
  forgetSnapshot(): void;
  listPages(): Promise<PageInfo[]>;
  selectPage(index: number): Promise<void>;
  closePage(index: number | undefined): Promise<void>;
  openPage(url: string | undefined): Promise<void>;
  armDialog(action: DialogAction): void;
  armFileChooser(filePath: string): void;
  /** 取走下一次点击要交给文件框的路径。没有登记时返回 undefined。 */
  takeArmedFile(): string | undefined;
  consoleLog(): ConsoleEntry[];
  networkLog(): NetworkEntry[];
  visualRoot?: string;
  databasePath?: string;
  judge?: PageJudge;
}
