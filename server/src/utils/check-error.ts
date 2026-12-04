import { HttpError } from "./httpError.js";

export type CheckErrorCode =
  | "TIMEOUT"
  | "DNS_FAILED"
  | "CONNECTION_REFUSED"
  | "TLS_ERROR"
  | "UNSAFE_URL"
  | "UNKNOWN";

interface ErrorDetails {
  name?: string;
  code?: string;
  cause?: unknown;
}

function isErrorDetails(value: unknown): value is ErrorDetails {
  return typeof value === "object" && value !== null;
}

function getErrorChain(error: unknown): ErrorDetails[] {
  const details: ErrorDetails[] = [];
  const seen = new Set<unknown>();
  let current: unknown = error;

  while (isErrorDetails(current) && !seen.has(current) && details.length < 6) {
    seen.add(current);
    details.push(current);
    current = current.cause;
  }

  return details;
}

/**
 * Maps fetch and DNS failures to safe, short codes for check-result storage.
 */
export function mapCheckError(error: unknown): CheckErrorCode {
  if (error instanceof HttpError && error.statusCode === 400) {
    if (error.message === "The monitor URL hostname could not be resolved.") {
      return "DNS_FAILED";
    }
    return "UNSAFE_URL";
  }

  const details = getErrorChain(error);
  const codes = details
    .map((detail) => detail.code)
    .filter((code): code is string => code !== undefined);
  const names = details
    .map((detail) => detail.name)
    .filter((name): name is string => name !== undefined);

  if (
    names.some((name) => name === "AbortError" || name === "TimeoutError") ||
    codes.some((code) =>
      ["ABORT_ERR", "ETIMEDOUT", "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_HEADERS_TIMEOUT"].includes(code),
    )
  ) {
    return "TIMEOUT";
  }
  if (
    codes.some((code) =>
      ["ENOTFOUND", "EAI_AGAIN", "ENODATA", "ESERVFAIL"].includes(code),
    )
  ) {
    return "DNS_FAILED";
  }
  if (
    codes.some((code) =>
      [
        "ECONNREFUSED",
        "ECONNRESET",
        "EHOSTUNREACH",
        "ENETUNREACH",
      ].includes(code),
    )
  ) {
    return "CONNECTION_REFUSED";
  }
  if (
    codes.some(
      (code) =>
        code.startsWith("ERR_TLS_") ||
        code.startsWith("ERR_SSL_") ||
        code.includes("CERT") ||
        code === "DEPTH_ZERO_SELF_SIGNED_CERT" ||
        code === "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
    )
  ) {
    return "TLS_ERROR";
  }

  return "UNKNOWN";
}
