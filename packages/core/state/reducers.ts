import { z } from "zod";

/** 累加执行步数。缺省的当前值按 0。 */
export function addStep(current: number, next: number): number {
  return (current ?? 0) + next;
}

/** 后一次写入覆盖前一次。空字符串也能清掉旧错误。 */
export function replaceText() {
  return z.string().default("");
}
