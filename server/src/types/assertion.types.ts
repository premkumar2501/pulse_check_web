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
