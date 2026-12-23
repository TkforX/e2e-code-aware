export interface DocumentSlice {
  documentId: string;
  /** 从文档标题到当前小节，用 / 连接。文首没有标题时是空字符串。 */
  heading: string;
  text: string;
  start: number;
  end: number;
}

/** 按标题和空行切开。标题本身不单独成片，它跟着后面的段落。 */
export function sliceMarkdown(documentId: string, markdown: string): DocumentSlice[] {
  const slices: DocumentSlice[] = [];
  const headings: string[] = [];
  let paragraphStart = -1;
  let paragraphEnd = -1;
  let offset = 0;

  const flush = () => {
    if (paragraphStart < 0) return;
    const text = markdown.slice(paragraphStart, paragraphEnd).trim();
    if (text) {
      slices.push({
        documentId,
        heading: headings.join(" / "),
        text,
        start: paragraphStart,
        end: paragraphEnd,
      });
    }
    paragraphStart = -1;
    paragraphEnd = -1;
  };

  for (const line of markdown.split("\n")) {
    const lineStart = offset;
    const lineEnd = offset + line.length;
    offset = lineEnd + 1;
    const heading = /^(#{1,6})\s+(.+?)\s*$/.exec(line);
    if (heading) {
      flush();
      const level = heading[1]?.length ?? 1;
      headings.splice(level - 1);
      headings[level - 1] = heading[2] ?? "";
      continue;
    }
    if (line.trim() === "") {
      flush();
      continue;
    }
    if (paragraphStart < 0) paragraphStart = lineStart;
    paragraphEnd = lineEnd;
  }
  flush();
  return slices;
}
