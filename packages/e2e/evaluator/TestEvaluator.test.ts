import { expect, test } from "vitest";
import { CANCELLED_ERROR, TestEvaluator } from "./TestEvaluator.ts";

test("动作没做完时不判断断言", () => {
  const verdict = TestEvaluator.step({
    actionOk: false,
    actionError: "操作超时",
    assertions: [{ ok: true, passed: true }],
  });
  expect(verdict).toEqual({ status: "failed", actionOk: false, error: "操作超时" });
  expect(verdict.assertionPassed).toBeUndefined();
});

test("点击做完但没有断言，不算断言通过", () => {
  const verdict = TestEvaluator.step({ actionOk: true, assertions: [] });
  expect(verdict).toEqual({ status: "passed", actionOk: true });
  expect(verdict.assertionPassed).toBeUndefined();
});

test("断言不成立和断言没做完分开", () => {
  const missed = TestEvaluator.step({
    actionOk: true,
    assertions: [{ ok: true, passed: false, error: "没有看到提交" }],
  });
  const unfinished = TestEvaluator.step({
    actionOk: true,
    assertions: [{ ok: false, error: "操作超时" }],
  });
  const silent = TestEvaluator.step({
    actionOk: true,
    assertions: [{ ok: true }],
  });

  expect(missed).toMatchObject({ status: "failed", actionOk: true, assertionPassed: false, error: "没有看到提交" });
  expect(unfinished.assertionPassed).toBeUndefined();
  expect(unfinished.error).toBe("操作超时");
  expect(silent.assertionPassed).toBeUndefined();
  expect(silent.error).toBe("断言没有返回结果");
});

test("整条用例没有成立的断言就不能通过", () => {
  const noAssertion = TestEvaluator.goal({
    cancelled: false,
    steps: [{ status: "passed" }],
    caseAssertions: [],
  });
  const stepPassed = TestEvaluator.goal({
    cancelled: false,
    steps: [{ status: "passed", assertionPassed: true }],
    caseAssertions: [],
  });
  const casePassed = TestEvaluator.goal({
    cancelled: false,
    steps: [{ status: "passed" }],
    caseAssertions: [{ ok: true, passed: true }],
  });

  expect(noAssertion).toMatchObject({ status: "failed", goalReached: false, error: "通过需要至少一条断言" });
  expect(stepPassed).toEqual({ status: "passed", goalReached: true });
  expect(casePassed).toEqual({ status: "passed", goalReached: true });
});

test("取消优先于还没跑到的断言", () => {
  const verdict = TestEvaluator.goal({
    cancelled: true,
    steps: [{ status: "skipped" }],
    caseAssertions: [],
  });
  expect(verdict).toEqual({ status: "cancelled", goalReached: false, error: CANCELLED_ERROR });
});

test("失败说明只停在能确定的那一层", () => {
  expect(
    TestEvaluator.failure({
      status: "passed",
      steps: [{ stepId: "open", status: "passed", assertionPassed: true }],
      caseAssertions: [],
    }),
  ).toBeUndefined();

  expect(
    TestEvaluator.failure({
      status: "failed",
      steps: [{ stepId: "submit", status: "failed", actionOk: false, error: "元素找不到" }],
      caseAssertions: [],
    }),
  ).toEqual({ layer: "action", stepId: "submit", message: "元素找不到" });

  expect(
    TestEvaluator.failure({
      status: "failed",
      steps: [{ stepId: "submit", status: "failed", actionOk: true, assertionPassed: false, error: "没有看到订单" }],
      caseAssertions: [],
    }),
  ).toEqual({ layer: "assertion", stepId: "submit", message: "没有看到订单" });

  expect(
    TestEvaluator.failure({
      status: "failed",
      error: "通过需要至少一条断言",
      steps: [{ stepId: "open", status: "passed", actionOk: true }],
      caseAssertions: [],
    }),
  ).toEqual({ layer: "missing_assertion", message: "通过需要至少一条断言" });

  expect(
    TestEvaluator.failure({
      status: "cancelled",
      error: CANCELLED_ERROR,
      steps: [{ stepId: "open", status: "skipped" }],
      caseAssertions: [],
    }),
  ).toEqual({ layer: "cancelled", message: CANCELLED_ERROR });
});

test("用例级断言没做完时，不把它写成条件不成立", () => {
  const verdict = TestEvaluator.goal({
    cancelled: false,
    steps: [{ status: "passed", assertionPassed: true }],
    caseAssertions: [{ ok: false, error: "操作超时" }],
  });
  expect(verdict).toMatchObject({ status: "failed", goalReached: false, error: "操作超时" });
});
