import { assertionSchema, locatorTargetSchema, selectValueSchema, waitConditionSchema } from "browser";
import { z } from "zod";

/**
 * 用例只能用这些动作，不接受脚本。
 * 截图是每步留下的证据，断言写在步骤上，所以它们都不是动作。
 */
export const stepActionSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("navigate"),
    url: z.string().min(1, "地址不能为空"),
  }),
  z.strictObject({
    type: z.literal("click"),
    target: locatorTargetSchema,
  }),
  z.strictObject({
    type: z.literal("fill"),
    target: locatorTargetSchema,
    value: z.string(),
  }),
  z.strictObject({
    type: z.literal("select"),
    target: locatorTargetSchema,
    value: selectValueSchema,
  }),
  z.strictObject({
    type: z.literal("upload"),
    target: locatorTargetSchema,
    // 本机路径由执行器按 fileId 解析。用例进 Git，不能写绝对路径。
    fileId: z
      .string()
      .min(1, "要提供 fileId")
      .refine((value) => !value.includes("/") && !value.includes("\\"), "上传步骤写 fileId，不写本机路径"),
  }),
  z.strictObject({
    type: z.literal("wait"),
    condition: waitConditionSchema,
  }),
  z.strictObject({
    type: z.literal("snapshot"),
  }),
]);

export type StepAction = z.infer<typeof stepActionSchema>;

export const testStepSchema = z.strictObject({
  id: z.string().min(1, "步骤 id 不能为空"),
  description: z.string().min(1, "步骤要有说明"),
  action: stepActionSchema,
  // 给人看的预期。成不成立只看 assertions，这段文字不参与执行。
  expectedResult: z.string().min(1, "步骤要写预期结果"),
  assertions: z.array(assertionSchema),
});

export type TestStep = z.infer<typeof testStepSchema>;
