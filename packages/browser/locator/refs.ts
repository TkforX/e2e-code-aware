import type { LocatorTarget } from "../types.ts";

export interface RefRecord {
  /** generic 这类节点点得动，但没有能写回用例的定位。 */
  target?: LocatorTarget;
}

const SKIPPED_ROLES = new Set(["generic", "none", "presentation", "text"]);

/**
 * 从同一次 ai 快照文本里抽出 ref。
 * 不再调用第二次 ariaSnapshot：下一次快照会换成新的 ref 表，agent 看到的 ref 就点不中了。
 */
export function indexSnapshotRefs(aria: string): Map<string, RefRecord> {
  const refs = new Map<string, RefRecord>();
  for (const rawLine of aria.split("\n")) {
    const line = rawLine.replace(/\r$/, "");
    const parsed = parseLine(line);
    if (!parsed) continue;
    refs.set(parsed.ref, { target: reusableRole(parsed.role, parsed.name) });
  }
  return refs;
}

function parseLine(line: string): { role: string; name?: string; ref: string } | undefined {
  const match = line.match(/^(\s*)- ([A-Za-z0-9_-]+)(?: "((?:\\"|[^"])*)")?(.*)$/);
  if (!match) return undefined;
  const role = match[2] ?? "";
  const quotedName = match[3]?.replace(/\\"/g, '"');
  const rest = match[4] ?? "";
  const ref = /\[ref=((?:f\d+)?e\d+)\]/.exec(rest)?.[1];
  if (!ref) return undefined;
  return { role, ref, name: quotedName || inlineText(rest) };
}

function inlineText(rest: string): string | undefined {
  // 行尾冒号后面还有内容，才是这个节点自己的文本。单独一个冒号表示下面还有子节点。
  const match = /:\s+(\S.*)$/.exec(rest);
  const text = match?.[1]?.trim();
  return text ? text : undefined;
}

function reusableRole(role: string, name: string | undefined): LocatorTarget | undefined {
  if (SKIPPED_ROLES.has(role)) return undefined;
  return name ? { role, name } : { role };
}
