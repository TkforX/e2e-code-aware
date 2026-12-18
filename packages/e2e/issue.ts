export function issueText(error: { issues: { message: string }[] }): string {
  const text = error.issues
    .map((issue) => issue.message)
    .filter((message) => message.length > 0)
    .join("；");
  return text || "格式不正确";
}
