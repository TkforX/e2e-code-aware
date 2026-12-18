import { MessagesValue, ReducedValue, StateSchema, type ExtractStateType, type ExtractUpdateType } from "@langchain/langgraph";
import { z } from "zod";
import { addStep, replaceText } from "./reducers.ts";

/**
 * 检查点里只放这一轮线程的状态。
 * 模型、工具表、外部知识不在这里，它们走运行时上下文。
 */
export const AgentState = new StateSchema({
  messages: MessagesValue,
  goal: z.string().default(""),
  plan: z.array(z.string()).default([]),
  step: new ReducedValue(z.number().default(0), {
    reducer: addStep,
  }),
  pendingReview: z.string().default(""),
  summary: z.string().default(""),
  error: replaceText(),
});

export type AgentStateType = ExtractStateType<typeof AgentState>;
export type AgentUpdateType = ExtractUpdateType<typeof AgentState>;
