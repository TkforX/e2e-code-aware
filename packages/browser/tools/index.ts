import type { ToolContext } from "../runtime/context.ts";
import type { BrowserTools } from "../types.ts";
import { assert } from "./assert.ts";
import { click, expectFile, fill, hover, press, scroll, select, setChecked, typeText, upload } from "./interaction.ts";
import { goBack, goForward, navigate, reload, wait } from "./navigation.ts";
import { dialog, locate, read, readLog, screenshot, snapshot, tabs } from "./observe.ts";

export function createTools(ctx: ToolContext): BrowserTools {
  return {
    navigate: (url) => navigate(ctx, url),
    goBack: () => goBack(ctx),
    goForward: () => goForward(ctx),
    reload: () => reload(ctx),
    snapshot: () => snapshot(ctx),
    click: (target, options) => click(ctx, target, options),
    hover: (target) => hover(ctx, target),
    fill: (target, value) => fill(ctx, target, value),
    type: (target, value) => typeText(ctx, target, value),
    press: (key, target) => press(ctx, key, target),
    check: (target) => setChecked(ctx, target, true),
    uncheck: (target) => setChecked(ctx, target, false),
    select: (target, value) => select(ctx, target, value),
    upload: (target, filePath) => upload(ctx, target, filePath),
    expectFile: (filePath) => expectFile(ctx, filePath),
    wait: (condition) => wait(ctx, condition),
    screenshot: (options) => screenshot(ctx, options),
    assert: (assertion) => assert(ctx, assertion),
    read: (target) => read(ctx, target),
    scroll: (action) => scroll(ctx, action),
    dialog: (action) => dialog(ctx, action),
    tabs: (action) => tabs(ctx, action),
    console: (query) => readLog(ctx.consoleLog(), query),
    network: (query) => readLog(ctx.networkLog(), query),
    locate: (target) => locate(ctx, target),
  };
}
