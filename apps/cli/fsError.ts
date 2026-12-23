/** Node 读文件失败时，用 code 区分“没有这个文件”和其他错误。 */
export function isEnoent(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}
