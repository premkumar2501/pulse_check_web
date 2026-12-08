import { performance } from "node:perf_hooks";
import type { MonitorDocument } from "../models/monitor.model.js";
import {
  assertionsNeedBody,
  evaluateAssertion,
  type AssertionOperator,
  type AssertionType,
  type CheckAssertion,
} from "./assertion.service.js";
import { mapCheckError } from "../utils/check-error.js";
import { assertSafeUrl } from "../utils/ssrf.js";

const MAX_RESPONSE_BYTES = 1024 * 1024;
const MAX_REDIRECTS = 3;
const USER_AGENT = "PulseCheck/1.0 (+uptime monitor)";
const assertionTypes: readonly AssertionType[] = [
  "bodyContains",
  "jsonPath",
  "maxResponseMs",
  "header",
];
const assertionOperators: readonly AssertionOperator[] = [
  "eq",
  "neq",
  "contains",
  "lt",
  "gt",
];

const assertionTypeSet = new Set<string>(assertionTypes);
const assertionOperatorSet = new Set<string>(assertionOperators);

function isAssertionType(value: string): value is AssertionType {
  return assertionTypeSet.has(value);
}

function isAssertionOperator(value: string): value is AssertionOperator {
  return assertionOperatorSet.has(value);
}

export interface CheckTimings {
  ttfb?: number;
  total: number;
}

export interface CheckOutcome {
  success: boolean;
  statusCode?: number;
  responseMs: number;
  error?: string;
  failedAssertion?: string;
  attempt: 1 | 2;
  timings: CheckTimings;
}

function toCheckAssertions(
  assertions: MonitorDocument["assertions"],
): CheckAssertion[] {
  console.log(assertions, "ASSERTIONS")
  return assertions.map((assertion) => {
    const type = assertion.type;
    const operator = assertion.operator;
    if (!isAssertionType(type) || !isAssertionOperator(operator)) {
      throw new Error("Monitor has an unsupported assertion.");
    }

    return {
      type,
      operator,
      ...(typeof assertion.target === "string"
        ? { target: assertion.target }
        : {}),
      value: assertion.value as unknown,
    };
  });
}

function requestHeaders(monitor: MonitorDocument): Headers {
  const headers = new Headers();
  for (const [name, value] of monitor.headers) {
    headers.set(name, value);
  }
  headers.set("user-agent", USER_AGENT);
  return headers;
}

async function readLimitedBody(response: Response): Promise<string> {
  if (!response.body) return "";

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytesRead = 0;
  try {
    while (bytesRead < MAX_RESPONSE_BYTES) {
      const { done, value } = await reader.read();
      if (done || value === undefined) break;

      const remaining = MAX_RESPONSE_BYTES - bytesRead;
      const chunk = value.byteLength > remaining
        ? value.subarray(0, remaining)
        : value;
      chunks.push(chunk);
      bytesRead += chunk.byteLength;

      if (bytesRead >= MAX_RESPONSE_BYTES) {
        await reader.cancel();
        break;
      }
    }
  } finally {
    reader.releaseLock();
  }

  const bodyBytes = new Uint8Array(bytesRead);
  let offset = 0;
  for (const chunk of chunks) {
    bodyBytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bodyBytes);
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function runAttempt(
  monitor: MonitorDocument,
  attempt: 1 | 2,
): Promise<CheckOutcome> {
  const startedAt = performance.now();
  let controller: AbortController | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const assertions = toCheckAssertions(monitor.assertions);
    const needsBody = assertionsNeedBody(assertions);
    const headers = requestHeaders(monitor);
    let url = monitor.url;
    let method = monitor.method;
    const bodyAllowed = !["GET", "HEAD"].includes(method);
    let body = bodyAllowed ? monitor.body : undefined;
    let redirects = 0;
    let response: Response;
    let ttfb = 0;

    controller = new AbortController();
    timeout = setTimeout(() => controller?.abort(), monitor.timeoutMs);

    while (true) {
      await assertSafeUrl(url);
      const requestStartedAt = performance.now();
      const init: RequestInit = {
        method,
        headers,
        signal: controller.signal,
        redirect: "manual",
      };
      if (body !== undefined) init.body = body;

      response = await fetch(url, init);
      ttfb = performance.now() - requestStartedAt;

      const location = response.headers.get("location");
      const isRedirect =
        [301, 302, 303, 307, 308].includes(response.status) &&
        location !== null;
      if (!isRedirect) break;

      await response.body?.cancel();
      if (redirects >= MAX_REDIRECTS) {
        throw new Error("Redirect limit exceeded.");
      }

      const previousUrl = new URL(url);
      url = new URL(location, url).toString();
      const nextUrl = new URL(url);
      if (previousUrl.origin !== nextUrl.origin) {
        for (const name of Array.from(headers.keys())) {
          if (name !== "user-agent") headers.delete(name);
        }
      }

      if (
        response.status === 303 ||
        ((response.status === 301 || response.status === 302) &&
          method === "POST")
      ) {
        method = "GET";
        body = undefined;
        headers.delete("content-length");
        headers.delete("content-type");
      }
      redirects += 1;
    }

    const responseBody = needsBody
      ? await readLimitedBody(response)
      : (await response.body?.cancel(), undefined);
    const completedMs = Math.max(0, Math.round(performance.now() - startedAt));
    const expectedStatus = monitor.expectedStatus.includes(response.status);
    if (!expectedStatus) {
      return {
        success: false,
        statusCode: response.status,
        responseMs: completedMs,
        failedAssertion: "expectedStatus",
        attempt,
        timings: { ttfb: Math.round(ttfb), total: completedMs },
      };
    }

    for (const assertion of assertions) {
      const result = evaluateAssertion(assertion, {
        ...(responseBody === undefined ? {} : { body: responseBody }),
        headers: response.headers,
        responseMs: completedMs,
      });
      if (!result.passed) {
        return {
          success: false,
          statusCode: response.status,
          responseMs: completedMs,
          failedAssertion: assertion.type,
          attempt,
          timings: { ttfb: Math.round(ttfb), total: completedMs },
        };
      }
    }

    return {
      success: true,
      statusCode: response.status,
      responseMs: completedMs,
      attempt,
      timings: { ttfb: Math.round(ttfb), total: completedMs },
    };
  } catch (error: unknown) {
    const responseMs = Math.max(0, Math.round(performance.now() - startedAt));
    return {
      success: false,
      responseMs,
      error: mapCheckError(error),
      attempt,
      timings: { total: responseMs },
    };
  } finally {
    if (timeout !== undefined) clearTimeout(timeout);
  }
}

/**
 * Runs a monitor request with SSRF validation, bounded redirects/body reading,
 * and the configured single retry.
 */
export async function runCheck(
  monitor: MonitorDocument,
): Promise<CheckOutcome> {
  const firstAttempt = await runAttempt(monitor, 1);
  if (firstAttempt.success || !monitor.retryBeforeFail) return firstAttempt;

  await delay(2000);
  return runAttempt(monitor, 2);
}
