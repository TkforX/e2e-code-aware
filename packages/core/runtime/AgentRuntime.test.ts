import { AIMessage, ToolMessage, type BaseMessage } from "@langchain/core/messages";
import { expect, test } from "vitest";
import { z } from "zod";
import type { ExternalKnowledge } from "../context/ContextRetriever.ts";
import { MemoryExtractor } from "../memory/MemoryExtractor.ts";
import { MemoryManager } from "../memory/MemoryManager.ts";
import { LongTermMemory } from "../memory/LongTermMemory.ts";
import { createCheckpointer } from "../persistence/Checkpointer.ts";
import { createMemoryStore } from "../persistence/Store.ts";
import { messageText, type AgentChatModel } from "../state/AgentContext.ts";
import { defineTool, ToolRegistry } from "../tools/ToolRegistry.ts";
import { AgentRuntime } from "./AgentRuntime.ts";

test("模型先调工具再结束，工具只执行一次", async () => {
  let calls = 0;
  const tools = new ToolRegistry();
  tools.register(
    defineTool({
      name: "echo",
      description: "回声",
      schema: z.object({ text: z.string() }),
      execute: async (input) => {
        calls += 1;
        return input.text;
      },
    }),
  );
  const runtime = new AgentRuntime({
    model: fakeModel(),
    tools,
    checkpointer: createCheckpointer(),
    store: createMemoryStore(),
  });
  const result = await runtime.start({ threadId: "tool-1", projectId: "p1", goal: "调用 echo" });
  const thread = await runtime.getThread("tool-1");
  expect(calls).toBe(1);
  expect(result.status).toBe("completed");
  expect(thread?.messages.filter((message) => ToolMessage.isInstance(message))).toHaveLength(1);
  expect(messageText(thread!.messages.at(-1)!)).toContain("完成");
});

test("审核会停住，同一个线程恢复后能继续，检查点里有计划和步骤", async () => {
  const runtime = new AgentRuntime({
    model: fakeModel(),
    tools: new ToolRegistry(),
    checkpointer: createCheckpointer(),
    store: createMemoryStore(),
  });
  const paused = await runtime.start({ threadId: "review-1", projectId: "p1", goal: "这是需要审核的任务" });
  const snapshot = await runtime.getThread("review-1");
  expect(paused.status).toBe("interrupted");
  expect(paused.pendingReview).toContain("需要审核");
  expect(snapshot?.plan.length).toBeGreaterThan(0);
  expect(snapshot?.step).toBeGreaterThan(0);

  const resumed = await runtime.resume({
    threadId: "review-1",
    projectId: "p1",
    decision: { approved: true, note: "优先用 role 定位" },
  });
  expect(resumed.status).toBe("completed");
});

test("两个线程读到同一条长期记忆，密码不会写入", async () => {
  const store = createMemoryStore();
  const checkpointer = createCheckpointer();
  const seen: string[] = [];
  const manager = new MemoryManager(new LongTermMemory(store));
  expect((await manager.confirm({ projectId: "p1", text: "密码是 abc" })).written).toBe(false);
  expect((await manager.confirm({ projectId: "p1", text: "优先用 role 定位" })).written).toBe(true);

  const first = new AgentRuntime({ model: fakeModel(seen), tools: new ToolRegistry(), checkpointer, store });
  const second = new AgentRuntime({ model: fakeModel(seen), tools: new ToolRegistry(), checkpointer, store });
  await first.start({ threadId: "mem-a", projectId: "p1", goal: "普通任务 A" });
  const secondRun = await second.start({ threadId: "mem-b", projectId: "p1", goal: "普通任务 B" });
  expect(secondRun.status).toBe("completed");
  const remembered = seen.filter((text) => text.includes("优先用 role 定位"));
  expect(remembered.length).toBeGreaterThanOrEqual(2);
  expect(seen.some((text) => text.includes("密码是 abc"))).toBe(false);
});

test("外部知识可以进入思考，但不会出现在检查点里", async () => {
  const seen: string[] = [];
  const knowledge: ExternalKnowledge = {
    async search() {
      return [
        { text: "EXT-DOC-8841" },
        { text: "SECRET-PASSWORD-99", sensitive: true },
      ];
    },
  };
  const runtime = new AgentRuntime({
    model: fakeModel(seen),
    tools: new ToolRegistry(),
    knowledge,
    checkpointer: createCheckpointer(),
    store: createMemoryStore(),
  });
  const result = await runtime.start({ threadId: "know-1", projectId: "p1", goal: "查看需求" });
  expect(result.status).toBe("completed");
  const thread = await runtime.getThread("know-1");
  const stateText = JSON.stringify(thread);
  expect(seen.some((text) => text.includes("EXT-DOC-8841"))).toBe(true);
  expect(seen.some((text) => text.includes("SECRET-PASSWORD-99"))).toBe(false);
  expect(stateText.includes("EXT-DOC-8841")).toBe(false);
  expect(stateText.includes("SECRET-PASSWORD-99")).toBe(false);
});

test("提取器拒绝含密码的句子", () => {
  const extractor = new MemoryExtractor();
  expect(extractor.extract("密码是 abc")).toEqual([]);
  expect(extractor.extract("优先用 role 定位")).toEqual([{ kind: "preference", text: "优先用 role 定位" }]);
});

function fakeModel(seen: string[] = []): AgentChatModel {
  let usedTool = false;
  const model: AgentChatModel = {
    bindTools() {
      return model;
    },
    async invoke(messages: BaseMessage[]) {
      const system = messages
        .filter((message) => message.type === "system")
        .map((message) => messageText(message))
        .join("\n");
      const dialogue = messages
        .filter((message) => message.type !== "system")
        .map((message) => messageText(message))
        .join("\n");
      seen.push(`${system}\n${dialogue}`);
      if (system.includes("只输出计划")) return new AIMessage("1. 执行目标");
      if (messages.some((message) => ToolMessage.isInstance(message))) return new AIMessage("完成");
      if (dialogue.includes("审核结果")) return new AIMessage("完成");
      if (dialogue.includes("需要审核")) return new AIMessage("需要审核：请确认这条规则");
      if (!usedTool) {
        usedTool = true;
        return new AIMessage({
          content: "",
          tool_calls: [{ id: "c1", name: "echo", args: { text: "你好" }, type: "tool_call" }],
        });
      }
      return new AIMessage("完成");
    },
  };
  return model;
}
