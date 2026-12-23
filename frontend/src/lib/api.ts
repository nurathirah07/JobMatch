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

/** A request still open after this long shows the "Waking the server…" notice (M3 plan G8). */
export const SLOW_REQUEST_MS = 3000;

type SlowListener = (slow: boolean) => void;
const slowListeners = new Set<SlowListener>();
let slowRequests = 0;

/** Hear `true` when a request has been open for SLOW_REQUEST_MS, and `false` once no slow request is left. */
export function subscribeSlowRequests(listener: SlowListener): () => void {
  slowListeners.add(listener);
  return () => {
    slowListeners.delete(listener);
  };
}

function notifySlow(slow: boolean): void {
  for (const listener of slowListeners) listener(slow);
}

/** Runs one request, counting it as slow once it passes SLOW_REQUEST_MS. */
async function trackSlow<T>(request: () => Promise<T>): Promise<T> {
  let slow = false;
  const timer = setTimeout(() => {
    slow = true;
    slowRequests += 1;
    if (slowRequests === 1) notifySlow(true);
  }, SLOW_REQUEST_MS);
  try {
    return await request();
  } finally {
    clearTimeout(timer);
    if (slow) {
      slowRequests -= 1;
      if (slowRequests === 0) notifySlow(false);
    }
  }
}

/** `slowByDesign`: the request is slow because of its work (a Gemini call), not a sleeping server, so it never shows the waking notice. */
export type ApiOptions = { method?: string; json?: unknown; body?: BodyInit; slowByDesign?: boolean };

export function apiFetch<T>(path: string, options: ApiOptions = {}): Promise<T> {
  return options.slowByDesign ? request<T>(path, options) : trackSlow(() => request<T>(path, options));
}

async function request<T>(path: string, options: ApiOptions): Promise<T> {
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
