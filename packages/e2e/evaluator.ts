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
};

function explainAssertion(assertion: AssertionObservation): string | undefined {
  if (!assertion.ok) return assertion.error || "断言没有做完";
  if (assertion.passed === true) return undefined;
  if (assertion.passed === false) return assertion.error || "断言不成立";
  return "断言没有返回结果";
}
