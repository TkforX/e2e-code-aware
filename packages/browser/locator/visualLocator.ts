import type { Locator, Page } from "playwright";
import type { VisualBox } from "./visual.ts";

/**
 * 视觉定位没有选择器，不能走 page.evaluate。
 * 这里用匹配到的区域中心做点击和填写，读值和勾选做不到。
 */
export function visualLocator(page: Page, box: VisualBox): Locator {
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const unsupported = (action: string) => {
    throw new Error(`视觉定位不能${action}，改用 label、role 或 css`);
  };
  const locator = {
    click: async () => {
      await page.mouse.click(center.x, center.y);
    },
    hover: async () => {
      await page.mouse.move(center.x, center.y);
    },
    fill: async (value: string) => {
      await page.mouse.click(center.x, center.y);
      await page.keyboard.press("ControlOrMeta+A");
      await page.keyboard.type(value);
    },
    pressSequentially: async (value: string) => {
      await page.mouse.click(center.x, center.y);
      await page.keyboard.type(value);
    },
    press: async (key: string) => {
      await page.mouse.click(center.x, center.y);
      await page.keyboard.press(key);
    },
    check: async () => unsupported("勾选"),
    uncheck: async () => unsupported("取消勾选"),
    selectOption: async () => unsupported("选择选项"),
    setInputFiles: async () => unsupported("上传文件"),
    scrollIntoViewIfNeeded: async () => undefined,
    waitFor: async () => undefined,
    innerText: async () => unsupported("读取文本"),
    inputValue: async () => unsupported("读取输入值"),
    isChecked: async () => unsupported("读取勾选状态"),
    textContent: async () => unsupported("读取文本"),
    filter: () => locator,
  };
  return locator as unknown as Locator;
}
