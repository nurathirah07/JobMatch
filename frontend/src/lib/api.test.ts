import {
  API_URL,
  ApiError,
  apiDownload,
  apiFetch,
  clearToken,
  getToken,
  setToken,
  setUnauthorizedHandler,
  SLOW_REQUEST_MS,
  subscribeSlowRequests,
} from "./api";
import { extractJob, listApplications } from "./endpoints";

const fetchMock = jest.fn();
const reply = (status: number, body?: unknown) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => {
    if (body === undefined) throw new Error("no body");
    return body;
  },
});

const failure = (promise: Promise<unknown>) =>
  promise.then(
    () => {
      throw new Error("expected the request to fail");
    },
    (error: ApiError) => error,
  );

beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
  clearToken();
  setUnauthorizedHandler(() => {});
});

test("sends the bearer token when logged in", async () => {
  setToken("abc");
  fetchMock.mockResolvedValue(reply(200, { ok: true }));
  await apiFetch("/me");
  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toBe("http://localhost:8000/me");
  expect(init.headers.Authorization).toBe("Bearer abc");
});

test("no Authorization header when logged out", async () => {
  fetchMock.mockResolvedValue(reply(200, {}));
  await apiFetch("/health");
  expect(fetchMock.mock.calls[0][1].headers.Authorization).toBeUndefined();
});

test("json option sends JSON", async () => {
  fetchMock.mockResolvedValue(reply(201, {}));
  await apiFetch("/auth/register", { method: "POST", json: { name: "Siti" } });
  const init = fetchMock.mock.calls[0][1];
  expect(init.headers["Content-Type"]).toBe("application/json");
  expect(init.body).toBe('{"name":"Siti"}');
});

test("FormData body leaves Content-Type to the browser", async () => {
  fetchMock.mockResolvedValue(reply(201, {}));
  await apiFetch("/resumes", { method: "POST", body: new FormData() });
  expect(fetchMock.mock.calls[0][1].headers["Content-Type"]).toBeUndefined();
});

test("401 clears the token and calls the handler", async () => {
  const handler = jest.fn();
  setUnauthorizedHandler(handler);
  setToken("old");
  fetchMock.mockResolvedValue(reply(401, { detail: "Your session has expired. Please log in again." }));
  await expect(apiFetch("/me")).rejects.toBeInstanceOf(ApiError);
  expect(getToken()).toBeNull();
  expect(handler).toHaveBeenCalledTimes(1);
});

test("401 from login does not call the handler", async () => {
  const handler = jest.fn();
  setUnauthorizedHandler(handler);
  fetchMock.mockResolvedValue(reply(401, { detail: "Email or password is incorrect." }));
  const error = await failure(apiFetch("/auth/login", { method: "POST" }));
  expect(error.message).toBe("Email or password is incorrect.");
  expect(handler).not.toHaveBeenCalled();
});

test("422 field errors are mapped by field name", async () => {
  fetchMock.mockResolvedValue(
    reply(422, {
      detail: [{ loc: ["body", "password"], msg: "Value error, Password is too long.", type: "value_error" }],
    }),
  );
  const error = await failure(apiFetch("/auth/register", { method: "POST", json: {} }));
  expect(error.status).toBe(422);
  expect(error.fieldErrors).toEqual({ password: "Password is too long." });
});

test("204 resolves to undefined", async () => {
  fetchMock.mockResolvedValue(reply(204));
  await expect(apiFetch("/resumes/1", { method: "DELETE" })).resolves.toBeUndefined();
});

test("network failure gives a friendly error", async () => {
  fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
  const error = await failure(apiFetch("/me"));
  expect(error).toBeInstanceOf(ApiError);
  expect(error.status).toBe(0);
  expect(error.message).toBe("Cannot reach the server. Check your connection and try again.");
});

describe("slow requests", () => {
  let heard: boolean[];
  let unsubscribe: () => void;

  /** A fetch that answers after `ms` milliseconds of fake time. */
  const answerAfter = (ms: number, outcome: "ok" | "fail" = "ok") =>
    new Promise((resolve, reject) => {
      setTimeout(() => (outcome === "ok" ? resolve(reply(200, {})) : reject(new TypeError("offline"))), ms);
    });

  beforeEach(() => {
    jest.useFakeTimers();
    heard = [];
    unsubscribe = subscribeSlowRequests((slow) => heard.push(slow));
  });

  afterEach(() => {
    unsubscribe();
    jest.useRealTimers();
  });

  test("filling in a job never shows the waking notice: Gemini is slow by design", async () => {
    fetchMock.mockImplementation(() => answerAfter(10_000));
    const request = extractJob({ text: "Junior Backend Developer" });
    await jest.advanceTimersByTimeAsync(10_000);
    await request;
    expect(heard).toEqual([]);
  });

  test("the threshold is 3 seconds", () => {
    expect(SLOW_REQUEST_MS).toBe(3000);
  });

  test("a request slower than 3 seconds reports slow, then not slow when it settles", async () => {
    fetchMock.mockImplementation(() => answerAfter(5000));
    const request = apiFetch("/me");
    await jest.advanceTimersByTimeAsync(2999);
    expect(heard).toEqual([]);
    await jest.advanceTimersByTimeAsync(1);
    expect(heard).toEqual([true]);
    await jest.advanceTimersByTimeAsync(2000);
    await request;
    expect(heard).toEqual([true, false]);
  });

  test("a request that settles in under 3 seconds never reports", async () => {
    fetchMock.mockImplementation(() => answerAfter(1000));
    const request = apiFetch("/me");
    await jest.advanceTimersByTimeAsync(1000);
    await request;
    await jest.advanceTimersByTimeAsync(5000);
    expect(heard).toEqual([]);
  });

  test("two slow requests report not slow only after both settle", async () => {
    fetchMock.mockImplementationOnce(() => answerAfter(4000)).mockImplementationOnce(() => answerAfter(6000));
    const first = apiFetch("/me");
    const second = apiFetch("/resumes");
    await jest.advanceTimersByTimeAsync(3000);
    expect(heard).toEqual([true]);
    await jest.advanceTimersByTimeAsync(1000);
    await first;
    expect(heard).toEqual([true]);
    await jest.advanceTimersByTimeAsync(2000);
    await second;
    expect(heard).toEqual([true, false]);
  });

  test("a failed slow request also reports not slow", async () => {
    fetchMock.mockImplementation(() => answerAfter(4000, "fail"));
    const request = failure(apiFetch("/me"));
    await jest.advanceTimersByTimeAsync(4000);
    expect((await request).status).toBe(0);
    expect(heard).toEqual([true, false]);
  });
});

describe("listApplications", () => {
  test("sends only the filters that are set", async () => {
    fetchMock.mockResolvedValue(reply(200, []));
    await listApplications({ company: "Kedai Data", stage: "applied", from: "2027-01-01" });
    const url = new URL(fetchMock.mock.calls[0][0] as string);
    expect(url.pathname).toBe("/applications");
    expect(Object.fromEntries(url.searchParams)).toEqual({ company: "Kedai Data", stage: "applied", from: "2027-01-01" });
  });

  test("with no filters there is no query string", async () => {
    fetchMock.mockResolvedValue(reply(200, []));
    await listApplications({ company: "", to: undefined });
    expect(new URL(fetchMock.mock.calls[0][0] as string).search).toBe("");
  });
});

const download = (status: number, options: { filename?: string; body?: unknown } = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: {
    get: (name: string) =>
      name.toLowerCase() === "content-disposition" && options.filename ? `attachment; filename="${options.filename}"` : null,
  },
  blob: async () => new Blob(["Company,Job title\n"], { type: "text/csv" }),
  json: async () => {
    if (options.body === undefined) throw new Error("no body");
    return options.body;
  },
});

test("apiDownload sends the token and returns the file with the server's name", async () => {
  setToken("abc");
  fetchMock.mockResolvedValue(download(200, { filename: "jobmatch-applications-2027-01-11.csv" }));

  const file = await apiDownload("/applications/export");

  expect(fetchMock).toHaveBeenCalledWith(`${API_URL}/applications/export`, {
    method: "GET",
    headers: { Authorization: "Bearer abc" },
  });
  expect(file.filename).toBe("jobmatch-applications-2027-01-11.csv");
  expect(file.blob.size).toBeGreaterThan(0);
});

test("apiDownload turns a 401 into an ApiError and logs out", async () => {
  setToken("abc");
  const unauthorized = jest.fn();
  setUnauthorizedHandler(unauthorized);
  fetchMock.mockResolvedValue(download(401, { body: { detail: "Could not validate credentials." } }));

  const error = await failure(apiDownload("/applications/export"));

  expect(error).toBeInstanceOf(ApiError);
  expect(error.status).toBe(401);
  expect(error.message).toBe("Could not validate credentials.");
  expect(unauthorized).toHaveBeenCalled();
  expect(getToken()).toBeNull();
});

test("apiDownload says when the server cannot be reached", async () => {
  fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
  const error = await failure(apiDownload("/applications/export"));
  expect(error.status).toBe(0);
  expect(error.message).toBe("Cannot reach the server. Check your connection and try again.");
});
