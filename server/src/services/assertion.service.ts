import { isDeepStrictEqual } from "node:util";

export type AssertionType =
  | "bodyContains"
  | "jsonPath"
  | "maxResponseMs"
  | "header";
export type AssertionOperator = "eq" | "neq" | "contains" | "lt" | "gt";

export interface CheckAssertion {
  type: AssertionType;
  target?: string;
  operator: AssertionOperator;
  value: unknown;
}

export interface AssertionContext {
  body?: string;
  headers: Headers;
  responseMs: number;
}

export interface AssertionResult {
  passed: boolean;
  message?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function valuesEqual(left: unknown, right: unknown): boolean {
  return isDeepStrictEqual(left, right);
}

function compare(
  actual: unknown,
  operator: AssertionOperator,
  expected: unknown,
): boolean {
  switch (operator) {
    case "eq":
      return valuesEqual(actual, expected);
    case "neq":
      return !valuesEqual(actual, expected);
    case "contains":
      if (typeof actual === "string" && typeof expected === "string") {
        return actual.includes(expected);
      }
      return Array.isArray(actual) && actual.some((value) => valuesEqual(value, expected));
    case "lt":
      return typeof actual === "number" &&
        typeof expected === "number" &&
        actual < expected;
    case "gt":
      return typeof actual === "number" &&
        typeof expected === "number" &&
        actual > expected;
  }
}

function resolveJsonPath(value: unknown, path: string): unknown {
  const segments = path.split(".").filter(Boolean);
  if (segments.length === 0) return undefined;

  let current = value;
  for (const segment of segments) {
    if (Array.isArray(current) && /^\d+$/.test(segment)) {
      current = current[Number(segment)];
    } else if (isRecord(current)) {
      current = current[segment];
    } else {
      return undefined;
    }
  }
  return current;
}

/**
 * Evaluates one monitor assertion without performing I/O or mutating input.
 */
export function evaluateAssertion(
  assertion: CheckAssertion,
  context: AssertionContext,
): AssertionResult {
  let actual: unknown;

  switch (assertion.type) {
    case "bodyContains":
      if (context.body === undefined) {
        return { passed: false, message: "bodyContains assertion has no response body." };
      }
      actual = context.body;
      break;
    case "jsonPath": {
      if (context.body === undefined || !assertion.target) {
        return { passed: false, message: "jsonPath assertion is missing a body or target." };
      }
      let parsedBody: unknown;
      try {
        parsedBody = JSON.parse(context.body);
      } catch {
        return { passed: false, message: "jsonPath response body is not valid JSON." };
      }
      actual = resolveJsonPath(parsedBody, assertion.target);
      break;
    }
    case "maxResponseMs":
      actual = context.responseMs;
      break;
    case "header":
      if (!assertion.target) {
        return { passed: false, message: "header assertion is missing a target." };
      }
      actual = context.headers.get(assertion.target) ?? undefined;
      break;
  }

  const passed = compare(actual, assertion.operator, assertion.value);
  return passed
    ? { passed: true }
    : { passed: false, message: `${assertion.type} assertion failed.` };
}

/**
 * Indicates whether assertions require reading the response body.
 */
export function assertionsNeedBody(
  assertions: readonly CheckAssertion[],
): boolean {
  return assertions.some(
    (assertion) =>
      assertion.type === "bodyContains" || assertion.type === "jsonPath",
  );
}

