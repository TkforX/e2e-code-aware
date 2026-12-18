/** 和 browser 包里取消操作的文案一致。执行器靠它把取消和页面错误分开。 */
export const CANCELLED_ERROR = "操作已取消";

export interface AssertionObservation {
  ok: boolean;
  passed?: boolean;
  error?: string;
}

export interface StepObservation {
  actionOk: boolean;
  actionError?: string;
  assertions: readonly AssertionObservation[];
}

export interface StepVerdict {
  status: "passed" | "failed";
  actionOk: boolean;
  /** 没有断言、动作没做完、或断言工具没跑完时不写。 */
  assertionPassed?: boolean;
  error?: string;
}

export interface GoalInput {
  cancelled: boolean;
  steps: readonly {
    status: "passed" | "failed" | "skipped";
    assertionPassed?: boolean;
    error?: string;
  }[];
  caseAssertions: readonly AssertionObservation[];
}

export interface GoalVerdict {
  status: "passed" | "failed" | "cancelled";
  goalReached: boolean;
  error?: string;
}

export const failureLayers = ["action", "assertion", "cancelled", "missing_assertion"] as const;
export type FailureLayer = (typeof failureLayers)[number];

/** 目前能从证据里确定的失败层次。产品缺陷、环境、数据这些先不下结论。 */
export interface FailureExplanation {
  layer: FailureLayer;
  stepId?: string;
  message: string;
}

export interface FailureInput {
  status: "passed" | "failed" | "cancelled";
  error?: string;
  steps: readonly {
    stepId: string;
    status: "passed" | "failed" | "skipped";
    actionOk?: boolean;
    assertionPassed?: boolean;
    error?: string;
  }[];
  caseAssertions: readonly AssertionObservation[];
}

/**
 * 三层结果：动作有没有做完，这一步断言成不成立，整条用例的目标达没达成。
 * 没有会话，所以不是一个会记住进度的对象。执行器每步把观察结果交过来。
 */
export const TestEvaluator = {
  step(observation: StepObservation): StepVerdict {
    if (!observation.actionOk) {
      return {
        status: "failed",
        actionOk: false,
        error: observation.actionError || "动作没有做完",
      };
    }
    if (observation.assertions.length === 0) return { status: "passed", actionOk: true };
    for (const assertion of observation.assertions) {
      const error = explainAssertion(assertion);
      if (error === undefined) continue;
      // 工具跑完了但条件不成立，才记 assertionPassed。超时这类没跑完的，不记。
      if (assertion.ok && assertion.passed === false) {
        return { status: "failed", actionOk: true, assertionPassed: false, error };
      }
      return { status: "failed", actionOk: true, error };
    }
    return { status: "passed", actionOk: true, assertionPassed: true };
  },

  goal(input: GoalInput): GoalVerdict {
    if (input.cancelled) return { status: "cancelled", goalReached: false, error: CANCELLED_ERROR };
    const failedStep = input.steps.find((step) => step.status === "failed");
    if (failedStep) return { status: "failed", goalReached: false, error: failedStep.error || "步骤失败" };
    const broken = input.caseAssertions.find((assertion) => explainAssertion(assertion) !== undefined);
    if (broken) return { status: "failed", goalReached: false, error: explainAssertion(broken) };
    const established =
      input.steps.some((step) => step.assertionPassed === true) ||
      input.caseAssertions.some((assertion) => assertion.ok && assertion.passed === true);
    // 点击做完不算通过。整条用例至少要有一条真正成立的断言。
    if (!established) return { status: "failed", goalReached: false, error: "通过需要至少一条断言" };
    return { status: "passed", goalReached: true };
  },

  /** 通过的报告没有失败说明。没通过时只指出停在动作、断言、取消，还是缺少断言。 */
  failure(input: FailureInput): FailureExplanation | undefined {
    if (input.status === "passed") return undefined;
    if (input.status === "cancelled" || input.error === CANCELLED_ERROR) {
      const step = input.steps.find((item) => item.error === CANCELLED_ERROR);
      return step
        ? { layer: "cancelled", stepId: step.stepId, message: CANCELLED_ERROR }
        : { layer: "cancelled", message: CANCELLED_ERROR };
    }
    const failed = input.steps.find((step) => step.status === "failed");
    if (failed) {
      if (failed.assertionPassed === false) {
        return { layer: "assertion", stepId: failed.stepId, message: failed.error || "断言不成立" };
      }
      return { layer: "action", stepId: failed.stepId, message: failed.error || "动作没有做完" };
    }
    const broken = input.caseAssertions.find((assertion) => explainAssertion(assertion) !== undefined);
    if (broken) {
      const conditionFailed = broken.ok && broken.passed === false;
      return {
        layer: conditionFailed ? "assertion" : "action",
        message: explainAssertion(broken) || "断言不成立",
      };
    }
    return { layer: "missing_assertion", message: input.error || "通过需要至少一条断言" };
  },
};

function explainAssertion(assertion: AssertionObservation): string | undefined {
  if (!assertion.ok) return assertion.error || "断言没有做完";
  if (assertion.passed === true) return undefined;
  if (assertion.passed === false) return assertion.error || "断言不成立";
  return "断言没有返回结果";
}
