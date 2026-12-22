export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

const TOKEN_KEY = "jobmatch_token";
const NETWORK_ERROR = "Cannot reach the server. Check your connection and try again.";
const GENERIC_ERROR = "Something went wrong. Please try again.";
const FIELD_ERROR = "Check the highlighted fields.";

export class ApiError extends Error {
  status: number;
  fieldErrors: Record<string, string>;

  constructor(status: number, message: string, fieldErrors: Record<string, string> = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

export function getToken(): string | null {
  return typeof window === "undefined" ? null : window.localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string): void {
  window.localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken(): void {
  window.localStorage.removeItem(TOKEN_KEY);
}

let onUnauthorized: () => void = () => {};

export function setUnauthorizedHandler(handler: () => void): void {
  onUnauthorized = handler;
}

type ValidationItem = { loc?: unknown[]; msg?: string };

function toApiError(status: number, body: unknown): ApiError {
  const detail = (body as { detail?: unknown } | null)?.detail;
  if (typeof detail === "string") return new ApiError(status, detail);
  if (Array.isArray(detail)) {
    const fieldErrors: Record<string, string> = {};
    for (const item of detail as ValidationItem[]) {
      const field = item.loc?.[item.loc.length - 1];
      if (typeof field === "string" && item.msg && !fieldErrors[field]) {
        fieldErrors[field] = item.msg.replace(/^Value error, /, "");
      }
    }
    return new ApiError(status, FIELD_ERROR, fieldErrors);
  }
  return new ApiError(status, GENERIC_ERROR);
}

export type ApiOptions = { method?: string; json?: unknown; body?: BodyInit };

export async function apiFetch<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let body = options.body;
  if (options.json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.json);
  }

  let response: { ok: boolean; status: number; json: () => Promise<unknown> };
  try {
    response = await fetch(`${API_URL}${path}`, { method: options.method ?? "GET", headers, body });
  } catch {
    throw new ApiError(0, NETWORK_ERROR);
  }

  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (response.ok) return data as T;

  if (response.status === 401 && !path.startsWith("/auth/")) {
    clearToken();
    onUnauthorized();
  }
  throw toApiError(response.status, data);
}
