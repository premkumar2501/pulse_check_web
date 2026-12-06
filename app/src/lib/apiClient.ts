export interface ApiEnvelope<T> {
  status: "success" | "error";
  message?: string;
  data?: T;
  meta?: Record<string, unknown>;
  errors?: Array<{ field: string; message: string }>;
}

export interface ApiResult<T> {
  data: T;
  message?: string;
  meta?: Record<string, unknown>;
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly errors: Array<{ field: string; message: string }> | undefined;

  constructor(
    message: string,
    status: number,
    errors?: Array<{ field: string; message: string }>,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.errors = errors;
  }
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

const apiBaseUrl = (
  import.meta.env.VITE_API_URL ?? "http://localhost:3000/api"
).replace(/\/+$/, "");
const tokenStorageKey = "pulse-check-auth";

function readTokens(): AuthTokens | null {
  if (typeof window === "undefined") return null;

  const saved = window.localStorage.getItem(tokenStorageKey);
  if (!saved) return null;

  try {
    const tokens: unknown = JSON.parse(saved);
    if (
      typeof tokens === "object" &&
      tokens !== null &&
      "accessToken" in tokens &&
      "refreshToken" in tokens &&
      typeof tokens.accessToken === "string" &&
      typeof tokens.refreshToken === "string"
    ) {
      return {
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
      };
    }
  } catch {
    window.localStorage.removeItem(tokenStorageKey);
  }

  return null;
}

function saveTokens(tokens: AuthTokens): void {
  window.localStorage.setItem(tokenStorageKey, JSON.stringify(tokens));
}

function clearTokens(): void {
  if (typeof window !== "undefined") {
    window.localStorage.removeItem(tokenStorageKey);
  }
}

async function decodeResponse<T>(response: Response): Promise<ApiResult<T>> {
  let envelope: ApiEnvelope<T> | undefined;
  if (response.status !== 204) {
    try {
      envelope = (await response.json()) as ApiEnvelope<T>;
    } catch {
      throw new ApiError("The server returned an invalid response.", response.status);
    }
  }

  if (!response.ok || envelope?.status === "error") {
    throw new ApiError(
      envelope?.message ?? `Request failed (${response.status}).`,
      response.status,
      envelope?.errors,
    );
  }

  const result: ApiResult<T> = { data: envelope?.data as T };
  if (envelope?.message !== undefined) result.message = envelope.message;
  if (envelope?.meta !== undefined) result.meta = envelope.meta;
  return result;
}

async function send(
  path: string,
  init: RequestInit,
  accessToken?: string,
): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);

  return fetch(`${apiBaseUrl}${path}`, { ...init, headers });
}

async function refreshTokens(): Promise<AuthTokens | null> {
  const current = readTokens();
  if (!current) return null;

  try {
    const response = await send("/auth/refresh", {
      method: "POST",
      body: JSON.stringify({ refreshToken: current.refreshToken }),
    });
    const result = await decodeResponse<AuthTokens>(response);
    const next = result.data;
    saveTokens(next);
    return next;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      clearTokens();
      return null;
    }
    throw error;
  }
}

async function requestResult<T>(
  path: string,
  init: RequestInit = {},
  options: { authenticated?: boolean } = {},
): Promise<ApiResult<T>> {
  const authenticated = options.authenticated ?? true;
  const tokens = authenticated ? readTokens() : null;
  let response = await send(path, init, tokens?.accessToken);

  if (
    response.status === 401 &&
    authenticated &&
    path !== "/auth/refresh" &&
    tokens
  ) {
    const refreshed = await refreshTokens();
    if (refreshed) {
      response = await send(path, init, refreshed.accessToken);
    }
  }

  if (response.status === 401 && authenticated) {
    clearTokens();
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("pulse-check-auth-expired"));
    }
  }

  return decodeResponse<T>(response);
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  options: { authenticated?: boolean } = {},
): Promise<T> {
  const result = await requestResult<T>(path, init, options);
  return result.data;
}

export const apiClient = {
  get: <T>(path: string, options?: { authenticated?: boolean }) =>
    request<T>(path, { method: "GET" }, options),
  getResult: <T>(path: string, options?: { authenticated?: boolean }) =>
    requestResult<T>(path, { method: "GET" }, options),
  post: <T>(
    path: string,
    body?: unknown,
    options?: { authenticated?: boolean },
  ) =>
    request<T>(
      path,
      {
        method: "POST",
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      },
      options,
    ),
  patch: <T>(
    path: string,
    body?: unknown,
    options?: { authenticated?: boolean },
  ) =>
    request<T>(
      path,
      {
        method: "PATCH",
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      },
      options,
    ),
  put: <T>(
    path: string,
    body?: unknown,
    options?: { authenticated?: boolean },
  ) =>
    request<T>(
      path,
      {
        method: "PUT",
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      },
      options,
    ),
  delete: <T>(path: string, options?: { authenticated?: boolean }) =>
    request<T>(path, { method: "DELETE" }, options),
  setTokens: saveTokens,
  getTokens: readTokens,
  clearTokens,
};
