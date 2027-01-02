import { jest } from "@jest/globals";

import { ApiError, createApi } from "../src/api.js";

const NETWORK = "Cannot reach the server. Check your connection and try again.";

function reply(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => (body === undefined ? Promise.reject(new Error("no body")) : body) };
}

/** A fetch that records each call and answers from `answer(url, init)`. */
function fakeFetch(answer) {
  const calls = [];
  const fetchImpl = (url, init) => {
    calls.push({ url, init });
    return Promise.resolve(answer(url, init));
  };
  return { fetchImpl, calls };
}

function api(fetchImpl, extra = {}) {
  return createApi({ baseUrl: "https://api.test", getToken: async () => "tok", fetchImpl, ...extra });
}

afterEach(() => jest.useRealTimers());

test("login posts the email and password as a form and returns the token", async () => {
  const { fetchImpl, calls } = fakeFetch(() => reply(200, { access_token: "new-token", token_type: "bearer" }));
  await expect(api(fetchImpl).login("siti@example.com", "pw 12345")).resolves.toBe("new-token");
  expect(calls[0].url).toBe("https://api.test/auth/login");
  expect(calls[0].init.method).toBe("POST");
  expect(String(calls[0].init.body)).toBe("username=siti%40example.com&password=pw+12345");
  expect(calls[0].init.headers.Authorization).toBeUndefined();
});

test("other calls send the token", async () => {
  const { fetchImpl, calls } = fakeFetch(() => reply(200, []));
  await api(fetchImpl).listResumes();
  await api(fetchImpl).listApplications();
  expect(calls.map((c) => c.url)).toEqual(["https://api.test/resumes", "https://api.test/applications"]);
  expect(calls[0].init.headers.Authorization).toBe("Bearer tok");
});

test("createJob sends the description as text and empty optional fields as null", async () => {
  const { fetchImpl, calls } = fakeFetch(() => reply(201, { id: 5 }));
  const job = await api(fetchImpl).createJob({ title: "Dev", company: "Kedai", location: "", url: "", description: "Build APIs" });
  expect(job).toEqual({ id: 5 });
  expect(calls[0].url).toBe("https://api.test/jobs");
  expect(JSON.parse(calls[0].init.body)).toEqual({ title: "Dev", company: "Kedai", location: null, url: null, text: "Build APIs" });
  expect(calls[0].init.headers["Content-Type"]).toBe("application/json");
});

test("createMatch, createApplication and extractJob post their bodies", async () => {
  const { fetchImpl, calls } = fakeFetch(() => reply(201, { id: 1 }));
  const client = api(fetchImpl);
  await client.createMatch(3, 5);
  await client.createApplication(9);
  await client.extractJob("page text");
  expect(calls.map((c) => [c.url, JSON.parse(c.init.body)])).toEqual([
    ["https://api.test/match", { resume_id: 3, job_id: 5 }],
    ["https://api.test/applications", { match_id: 9 }],
    ["https://api.test/jobs/extract", { text: "page text" }],
  ]);
});

test("a failed reply throws the server's detail", async () => {
  const { fetchImpl } = fakeFetch(() => reply(429, { detail: "You have filled in 30 jobs today." }));
  const error = await api(fetchImpl).extractJob("x").catch((e) => e);
  expect(error).toBeInstanceOf(ApiError);
  expect(error.status).toBe(429);
  expect(error.message).toBe("You have filled in 30 jobs today.");
});

test("a 422 list becomes one message with the errors per field", async () => {
  const detail = [{ loc: ["body", "title"], msg: "Value error, Enter the job title." }];
  const { fetchImpl } = fakeFetch(() => reply(422, { detail }));
  const error = await api(fetchImpl).createJob({ title: "", company: "A", location: "", url: "", description: "x" }).catch((e) => e);
  expect(error.message).toBe("Check the highlighted fields.");
  expect(error.fieldErrors).toEqual({ title: "Enter the job title." });
});

test("a reply without JSON gives the generic message", async () => {
  const { fetchImpl } = fakeFetch(() => reply(500));
  await expect(api(fetchImpl).listResumes()).rejects.toThrow("Something went wrong. Please try again.");
});

test("a failed connection gives the network message", async () => {
  const error = await api(() => Promise.reject(new TypeError("Failed to fetch"))).listResumes().catch((e) => e);
  expect(error).toBeInstanceOf(ApiError);
  expect(error.status).toBe(0);
  expect(error.message).toBe(NETWORK);
});

test("a 401 outside /auth calls onUnauthorized once; a failed login does not", async () => {
  const onUnauthorized = jest.fn();
  const { fetchImpl } = fakeFetch(() => reply(401, { detail: "Not authenticated" }));
  await expect(api(fetchImpl, { onUnauthorized }).listResumes()).rejects.toThrow("Not authenticated");
  expect(onUnauthorized).toHaveBeenCalledTimes(1);
  await expect(api(fetchImpl, { onUnauthorized }).login("a@b.my", "x")).rejects.toThrow();
  expect(onUnauthorized).toHaveBeenCalledTimes(1);
});

test("a request open for 3 seconds reports slow, and not slow once it settles", async () => {
  jest.useFakeTimers();
  const onSlow = jest.fn();
  let answer;
  const fetchImpl = () => new Promise((resolve) => (answer = resolve));
  const pending = api(fetchImpl, { onSlow }).listResumes();
  await jest.advanceTimersByTimeAsync(2999);
  expect(onSlow).not.toHaveBeenCalled();
  await jest.advanceTimersByTimeAsync(1);
  expect(onSlow).toHaveBeenLastCalledWith(true);
  answer(reply(200, []));
  await pending;
  expect(onSlow).toHaveBeenLastCalledWith(false);
});

test("fill-in is slow because of Gemini, so it never reports slow", async () => {
  jest.useFakeTimers();
  const onSlow = jest.fn();
  let answer;
  const pending = api(() => new Promise((resolve) => (answer = resolve)), { onSlow }).extractJob("x");
  await jest.advanceTimersByTimeAsync(5000);
  answer(reply(200, {}));
  await pending;
  expect(onSlow).not.toHaveBeenCalled();
});

test("a request still open after 90 seconds is stopped with the network message", async () => {
  jest.useFakeTimers();
  const fetchImpl = (url, init) =>
    new Promise((resolve, reject) => init.signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))));
  const pending = api(fetchImpl).listResumes().catch((e) => e);
  await jest.advanceTimersByTimeAsync(89999);
  await jest.advanceTimersByTimeAsync(1);
  const error = await pending;
  expect(error.message).toBe(NETWORK);
});
