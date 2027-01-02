// The same messages as the site's frontend/src/lib/api.ts.
const NETWORK_ERROR = "Cannot reach the server. Check your connection and try again.";
const GENERIC_ERROR = "Something went wrong. Please try again.";
const FIELD_ERROR = "Check the highlighted fields.";

export class ApiError extends Error {
  /** `status` 0 means the server was not reached. `fieldErrors` maps a request field to its message. */
  constructor(status, message, fieldErrors = {}) {
    super(message);
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

function toApiError(status, body) {
  const detail = body && typeof body === "object" ? body.detail : undefined;
  if (typeof detail === "string") return new ApiError(status, detail);
  if (Array.isArray(detail)) {
    const fieldErrors = {};
    for (const item of detail) {
      const field = item && Array.isArray(item.loc) ? item.loc[item.loc.length - 1] : undefined;
      if (typeof field === "string" && item.msg && !fieldErrors[field]) fieldErrors[field] = item.msg.replace(/^Value error, /, "");
    }
    return new ApiError(status, FIELD_ERROR, fieldErrors);
  }
  return new ApiError(status, GENERIC_ERROR);
}

/**
 * The JobMatch API as the popup uses it. `getToken` may return a promise (chrome.storage is async).
 * `onSlow(true)` fires when requests stay open for `slowMs`, `onSlow(false)` when none is left: the
 * free server can take a minute to wake (M7 plan E9). A request is stopped after `timeoutMs`.
 */
export function createApi({ baseUrl, getToken, onUnauthorized = () => {}, onSlow = () => {}, fetchImpl = fetch, timeoutMs = 90000, slowMs = 3000 }) {
  let slowRequests = 0;

  async function trackSlow(run) {
    let slow = false;
    const timer = setTimeout(() => {
      slow = true;
      slowRequests += 1;
      if (slowRequests === 1) onSlow(true);
    }, slowMs);
    try {
      return await run();
    } finally {
      clearTimeout(timer);
      if (slow) {
        slowRequests -= 1;
        if (slowRequests === 0) onSlow(false);
      }
    }
  }

  async function send(path, { method = "GET", json, form, slowByDesign = false } = {}) {
    const run = async () => {
      const headers = {};
      let body;
      if (!path.startsWith("/auth/")) {
        const token = await getToken();
        if (token) headers.Authorization = `Bearer ${token}`;
      }
      if (json !== undefined) {
        headers["Content-Type"] = "application/json";
        body = JSON.stringify(json);
      } else if (form !== undefined) {
        headers["Content-Type"] = "application/x-www-form-urlencoded";
        body = new URLSearchParams(form).toString();
      }

      const controller = new AbortController();
      const stop = setTimeout(() => controller.abort(), timeoutMs);
      let response;
      try {
        response = await fetchImpl(`${baseUrl}${path}`, { method, headers, body, signal: controller.signal });
      } catch {
        throw new ApiError(0, NETWORK_ERROR);
      } finally {
        clearTimeout(stop);
      }

      if (response.status === 204) return undefined;
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        if (response.status === 401 && !path.startsWith("/auth/")) onUnauthorized();
        throw toApiError(response.status, data);
      }
      return data;
    };
    // Fill-in is slow because of its Gemini call, not a sleeping server: no waking notice (as on the site).
    return slowByDesign ? run() : trackSlow(run);
  }

  return {
    async login(email, password) {
      const data = await send("/auth/login", { method: "POST", form: { username: email, password } });
      return data.access_token;
    },
    listResumes: () => send("/resumes"),
    listApplications: () => send("/applications"),
    extractJob: (text) => send("/jobs/extract", { method: "POST", json: { text }, slowByDesign: true }),
    createJob: ({ title, company, location, url, description }) =>
      send("/jobs", { method: "POST", json: { title, company, location: location || null, url: url || null, text: description } }),
    createMatch: (resumeId, jobId) => send("/match", { method: "POST", json: { resume_id: resumeId, job_id: jobId } }),
    createApplication: (matchId) => send("/applications", { method: "POST", json: { match_id: matchId } }),
  };
}
