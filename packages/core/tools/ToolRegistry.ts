import { defineTool, type Tool } from "./Tool.ts";

export class ToolRegistry {
  private readonly tools: Tool[] = [];

  register(tool: Tool): void {
    if (tool.name.trim().length === 0) throw new Error("工具名称不能为空");
    if (tool.description.trim().length === 0) throw new Error("工具说明不能为空");
    if (this.tools.some((item) => item.name === tool.name)) {
      throw new Error(`已有同名工具：${tool.name}`);
    }
    this.tools.push(tool);
  }

  get(name: string): Tool | undefined {
    return this.tools.find((item) => item.name === name);
  }

  list(): readonly Tool[] {
    return this.tools;
  }
}

export { defineTool };
