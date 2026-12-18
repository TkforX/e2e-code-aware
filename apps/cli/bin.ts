#!/usr/bin/env node
import { createBrowserSession } from "browser";
import { execute } from "./main.ts";

// 同一个信号交给会话和执行器，取消才能停掉正在跑的浏览器操作。
const controller = new AbortController();
let stopping = false;
const stop = () => {
  if (stopping) process.exit(1);
  stopping = true;
  controller.abort();
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

const code = await execute(process.argv.slice(2), console, {
  cwd: process.cwd(),
  createSession: createBrowserSession,
  signal: controller.signal,
});
process.exit(code);
