import type { LocatorTarget } from "../types.ts";

export interface RefRecord {
  /** generic 这类节点点得动，但没有能写回用例的定位。 */
  target?: LocatorTarget;
}

const SKIPPED_ROLES = new Set(["generic", "none", "presentation", "text"]);
/** 节点上的 Playwright ref。iframe 里是 f1e3 这种。 */
const SNAPSHOT_REF = /\[ref=((?:f\d+)?e\d+)\]/;
/** 行尾冒号后的节点文本。单独一个冒号表示还有子节点。 */
const INLINE_TEXT = /:\s+(\S.*)$/;
const ROLE_NAME = /^[A-Za-z0-9_-]+/;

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
  const body = line.trimStart();
  if (!body.startsWith("- ")) return undefined;

  let rest = body.slice(2);
  const role = ROLE_NAME.exec(rest)?.[0];
  if (!role) return undefined;
  rest = rest.slice(role.length);

  let quotedName: string | undefined;
  if (rest.startsWith(' "')) {
    const quoted = readQuotedName(rest.slice(1));
    // 引号没闭合时，这一行不当成快照节点。
    if (!quoted) return undefined;
    quotedName = quoted.value;
    rest = quoted.rest;
  }

  const ref = SNAPSHOT_REF.exec(rest)?.[1];
  if (!ref) return undefined;
  return { role, ref, name: quotedName || inlineText(rest) };
}

function readQuotedName(text: string): { value: string; rest: string } | undefined {
  if (!text.startsWith('"')) return undefined;
  let value = "";
  for (let index = 1; index < text.length; index += 1) {
    const char = text[index];
    if (char === "\\" && text[index + 1] === '"') {
      value += '"';
      index += 1;
      continue;
    }
    if (char === '"') return { value, rest: text.slice(index + 1) };
    value += char;
  }
  return undefined;
}

function inlineText(rest: string): string | undefined {
  const match = INLINE_TEXT.exec(rest);
  const text = match?.[1]?.trim();
  return text ? text : undefined;
}

function reusableRole(role: string, name: string | undefined): LocatorTarget | undefined {
  if (SKIPPED_ROLES.has(role)) return undefined;
  return name ? { role, name } : { role };
}
