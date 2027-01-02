import { jest } from "@jest/globals";

import { SITE_URL } from "../src/config.js";
import { startPopup } from "../src/popup.js";

const POSTING_URL = "https://careers.example.my/jobs/42";
const posting = {
  "@type": "JobPosting",
  title: "Junior Backend Developer",
  hiringOrganization: { name: "Kedai Data Sdn Bhd" },
  jobLocation: { address: { addressLocality: "Kuala Lumpur" } },
  url: POSTING_URL,
  description: "<p>Build REST APIs in Python.</p>",
};
const postingPage = { url: POSTING_URL, blocks: [JSON.stringify(posting)], selection: "", text: "Junior Backend Developer page" };
const plainPage = { url: "https://jobs.example.my/7", blocks: [], selection: "", text: "Frontend Developer at Pasar Digital" };
const resumes = [
  { id: 1, label: "CV 2026", is_default: false },
  { id: 2, label: "CV final", is_default: true },
];

function reply(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

/** Answers requests by "METHOD /path"; anything else is a 404. Records every call. */
function fakeServer(routes) {
  const calls = [];
  const fetchImpl = (url, init = {}) => {
    const key = `${init.method ?? "GET"} ${new URL(url).pathname}`;
    calls.push({ key, init });
    const route = routes[key];
    if (!route) return Promise.resolve(reply(404, { detail: "Not found" }));
    return typeof route === "function" ? route(init) : Promise.resolve(route);
  };
  return { fetchImpl, calls, sent: (key) => calls.filter((c) => c.key === key) };
}

const signedIn = {
  "GET /resumes": reply(200, resumes),
  "GET /applications": reply(200, []),
  "POST /jobs": reply(201, { id: 11 }),
  "POST /match": reply(201, { id: 22, total_score: 72 }),
  "POST /applications": reply(201, { id: 33 }),
};

function fakeChrome({ page = postingPage, refuse = false, token = "tok" } = {}) {
  const store = new Map(token ? [["token", token]] : []);
  return {
    store,
    tabs: { query: jest.fn(async () => [{ id: 7 }]) },
    scripting: {
      executeScript: jest.fn(async () => {
        if (refuse) throw new Error("Cannot access a chrome:// URL");
        return [{ result: page }];
      }),
    },
    storage: {
      local: {
        get: async (key) => (store.has(key) ? { [key]: store.get(key) } : {}),
        set: async (items) => Object.entries(items).forEach(([k, v]) => store.set(k, v)),
        remove: async (key) => store.delete(key),
      },
    },
  };
}

async function flush() {
  for (let i = 0; i < 30; i += 1) await Promise.resolve();
}

/** Opens the popup; with wait: false it returns while the popup is still loading. */
async function open({ chrome = fakeChrome(), routes = signedIn, wait = true } = {}) {
  document.body.innerHTML = "";
  const root = document.createElement("main");
  document.body.append(root);
  const server = fakeServer(routes);
  const done = startPopup({ root, chromeApi: chrome, fetchImpl: server.fetchImpl });
  if (wait) await done;
  await flush();
  return { root, chrome, server, done };
}

const byLabel = (root, text) => {
  const label = [...root.querySelectorAll("label")].find((l) => l.textContent === text);
  return label && root.querySelector(`#${label.htmlFor}`);
};
const button = (root, text) => [...root.querySelectorAll("button")].find((b) => b.textContent.trim() === text);
const link = (root, text) => [...root.querySelectorAll("a")].find((a) => a.textContent === text);
const heading = (root) => root.querySelector("h2")?.textContent.trim();

async function type(input, value) {
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}
async function press(target) {
  target.click();
  await flush();
}
async function submit(root) {
  root.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  await flush();
}

afterEach(() => jest.useRealTimers());

test("without a token the log-in view shows", async () => {
  const { root, server } = await open({ chrome: fakeChrome({ token: null }) });
  expect(heading(root)).toBe("Log in");
  expect(byLabel(root, "Email")).not.toBeNull();
  expect(byLabel(root, "Password").type).toBe("password");
  expect(link(root, "Create an account").href).toBe(`${SITE_URL}/register`);
  expect(server.calls).toHaveLength(0);
});

test("a valid log-in keeps the token and goes on to the job", async () => {
  const chrome = fakeChrome({ token: null });
  const { root, server } = await open({ chrome, routes: { ...signedIn, "POST /auth/login": reply(200, { access_token: "t1" }) } });
  await type(byLabel(root, "Email"), " siti@example.com ");
  await type(byLabel(root, "Password"), "secret123");
  await submit(root);
  expect(String(server.sent("POST /auth/login")[0].init.body)).toBe("username=siti%40example.com&password=secret123");
  expect(chrome.store.get("token")).toBe("t1");
  expect(byLabel(root, "Job title").value).toBe("Junior Backend Developer");
});

test("a bad email shows its error without a request", async () => {
  const { root, server } = await open({ chrome: fakeChrome({ token: null }) });
  await type(byLabel(root, "Email"), "siti");
  await submit(root);
  expect(root.textContent).toContain("Enter a valid email address.");
  expect(root.textContent).toContain("Enter your password.");
  expect(byLabel(root, "Email").getAttribute("aria-invalid")).toBe("true");
  expect(document.activeElement).toBe(byLabel(root, "Email"));
  expect(server.sent("POST /auth/login")).toHaveLength(0);
});

test("a failed log-in shows the server's message in an alert", async () => {
  const routes = { "POST /auth/login": reply(401, { detail: "Incorrect email or password." }) };
  const { root } = await open({ chrome: fakeChrome({ token: null }), routes });
  await type(byLabel(root, "Email"), "siti@example.com");
  await type(byLabel(root, "Password"), "wrong-one");
  await submit(root);
  expect(root.querySelector('[role="alert"]').textContent).toBe("Incorrect email or password.");
});

test("expired session: a 401 while loading returns to log in and forgets the token", async () => {
  const chrome = fakeChrome();
  const { root } = await open({ chrome, routes: { ...signedIn, "GET /resumes": reply(401, { detail: "Not authenticated" }) } });
  expect(heading(root)).toBe("Log in");
  expect(root.textContent).toContain("Your session ended. Log in again.");
  expect(chrome.store.has("token")).toBe(false);
});

test("unreadable page: Chrome refuses the tab", async () => {
  const { root, server } = await open({ chrome: fakeChrome({ refuse: true }) });
  expect(root.textContent).toContain("This page can't be read. Open a job post and try again.");
  expect(server.calls).toHaveLength(0);
});

test("no resumes: the user is sent to upload one", async () => {
  const { root } = await open({ routes: { ...signedIn, "GET /resumes": reply(200, []) } });
  expect(root.textContent).toContain("Upload a resume on JobMatch first.");
  expect(link(root, "Go to My Resumes").href).toBe(`${SITE_URL}/resumes`);
});

test("already saved view: the job at this link is on the tracker, so nothing is saved again", async () => {
  const applications = [{ id: 5, job: { url: `${POSTING_URL}#apply` } }];
  const { root, server } = await open({ routes: { ...signedIn, "GET /applications": reply(200, applications) } });
  expect(heading(root)).toBe("Already on your tracker");
  expect(link(root, "Open the application").href).toBe(`${SITE_URL}/applications/5`);
  expect(link(root, "Open the application").target).toBe("_blank");
  expect(server.sent("POST /jobs")).toHaveLength(0);
});

test("a page with job data fills the form and selects the default resume", async () => {
  const { root } = await open();
  expect(byLabel(root, "Job title").value).toBe("Junior Backend Developer");
  expect(byLabel(root, "Company").value).toBe("Kedai Data Sdn Bhd");
  expect(byLabel(root, "Location (optional)").value).toBe("Kuala Lumpur");
  expect(byLabel(root, "Link to the job post (optional)").value).toBe(POSTING_URL);
  expect(byLabel(root, "Job description").value).toBe("Build REST APIs in Python.");
  expect(byLabel(root, "Resume").value).toBe("2");
  expect(byLabel(root, "Resume").selectedOptions[0].textContent).toBe("CV final (default)");
  expect(root.textContent).toContain("Filled in from the page. Check the details, then press Save and match.");
  expect(button(root, "Fill in the details")).toBeUndefined();
});

test("fields are set as text: markup from the page never becomes elements", async () => {
  const evil = { ...posting, title: "<img src=x onerror=alert(1)>" };
  const page = { ...postingPage, blocks: [JSON.stringify(evil)] };
  const { root } = await open({ chrome: fakeChrome({ page }) });
  expect(root.querySelector("img")).toBeNull();
  expect(byLabel(root, "Job title").value).toBe("<img src=x onerror=alert(1)>");
});

test("without job data the form is empty, and nothing goes to Gemini until the button is pressed", async () => {
  const extract = jest.fn(async () =>
    reply(200, { title: "Frontend Developer", company: "Pasar Digital", location: "Cyberjaya", url: "", description: "Build React screens.", source: "ai" }),
  );
  const { root, server } = await open({ chrome: fakeChrome({ page: plainPage }), routes: { ...signedIn, "POST /jobs/extract": extract } });
  expect(byLabel(root, "Job title").value).toBe("");
  expect(root.textContent).toContain("The page text goes to Google Gemini to read the details.");
  expect(server.sent("POST /jobs/extract")).toHaveLength(0);

  await press(button(root, "Fill in the details"));
  expect(JSON.parse(server.sent("POST /jobs/extract")[0].init.body)).toEqual({ text: plainPage.text });
  expect(byLabel(root, "Job title").value).toBe("Frontend Developer");
  expect(byLabel(root, "Link to the job post (optional)").value).toBe(plainPage.url);
  expect(root.textContent).toContain("Filled in by Gemini. Check the details, then press Save and match.");
});

test("Save and match with an empty title shows the site's message and sends nothing", async () => {
  const { root, server } = await open();
  await type(byLabel(root, "Job title"), "  ");
  await submit(root);
  expect(root.textContent).toContain("Enter the job title.");
  expect(document.activeElement).toBe(byLabel(root, "Job title"));
  expect(server.sent("POST /jobs")).toHaveLength(0);
});

test("Save and match saves the job, matches it and tracks it, then shows the score and links", async () => {
  const { root, server } = await open();
  await submit(root);
  expect(JSON.parse(server.sent("POST /jobs")[0].init.body)).toEqual({
    title: "Junior Backend Developer",
    company: "Kedai Data Sdn Bhd",
    location: "Kuala Lumpur",
    url: POSTING_URL,
    text: "Build REST APIs in Python.",
  });
  expect(JSON.parse(server.sent("POST /match")[0].init.body)).toEqual({ resume_id: 2, job_id: 11 });
  expect(heading(root)).toBe("Saved to your tracker");
  expect(root.textContent.replace(/\s+/g, " ")).toContain("Match score 72 of 100");
  expect(link(root, "Open the match result").href).toBe(`${SITE_URL}/match/22`);
  expect(link(root, "Open the match result").target).toBe("_blank");
  expect(link(root, "Open the application").href).toBe(`${SITE_URL}/applications/33`);
});

test("while saving, the button says it is busy", async () => {
  let answer;
  const { root } = await open({ routes: { ...signedIn, "POST /jobs": () => new Promise((resolve) => (answer = resolve)) } });
  const save = button(root, "Save and match");
  await submit(root);
  expect(save.disabled).toBe(true);
  expect(save.getAttribute("aria-busy")).toBe("true");
  answer(reply(422, { detail: "Something is off." }));
  await flush();
  expect(save.hasAttribute("aria-busy")).toBe(false);
  expect(save.disabled).toBe(false);
});

test("a server error on the resume shows under Resume", async () => {
  const detail = [{ loc: ["body", "resume_id"], msg: "Value error, Choose a resume." }];
  const { root } = await open({ routes: { ...signedIn, "POST /match": reply(422, { detail }) } });
  await submit(root);
  const resume = byLabel(root, "Resume");
  expect(resume.getAttribute("aria-invalid")).toBe("true");
  expect(document.getElementById(resume.getAttribute("aria-describedby")).textContent).toBe("Choose a resume.");
});

test("a fill-in keeps what the user typed where Gemini found nothing", async () => {
  const extract = async () => reply(200, { title: "Frontend Developer", company: "", location: "", url: "", description: "Build React screens.", source: "ai" });
  const { root } = await open({ chrome: fakeChrome({ page: plainPage }), routes: { ...signedIn, "POST /jobs/extract": extract } });
  await type(byLabel(root, "Company"), "Pasar Digital");
  await submit(root);
  expect(root.textContent).toContain("Enter the job title.");
  await press(button(root, "Fill in the details"));
  expect(byLabel(root, "Company").value).toBe("Pasar Digital");
  expect(byLabel(root, "Job title").value).toBe("Frontend Developer");
  expect(byLabel(root, "Job title").hasAttribute("aria-invalid")).toBe(false);
});

test("a server error for one field shows under that field", async () => {
  const detail = [{ loc: ["body", "text"], msg: "Value error, Paste the job description." }];
  const { root } = await open({ routes: { ...signedIn, "POST /jobs": reply(422, { detail }) } });
  await submit(root);
  const description = byLabel(root, "Job description");
  expect(description.getAttribute("aria-invalid")).toBe("true");
  expect(document.getElementById(description.getAttribute("aria-describedby")).textContent).toBe("Paste the job description.");
});

test("a failed load shows the error with Try again", async () => {
  let fail = true;
  const routes = { ...signedIn, "GET /resumes": () => Promise.resolve(fail ? reply(500, null) : reply(200, resumes)) };
  const { root } = await open({ routes });
  expect(root.querySelector('[role="alert"]').textContent).toBe("Something went wrong. Please try again.");
  fail = false;
  await press(button(root, "Try again"));
  expect(byLabel(root, "Job title").value).toBe("Junior Backend Developer");
});

test("waking notice: a request open for 3 seconds shows it, and it goes when the request settles", async () => {
  jest.useFakeTimers();
  let answer;
  const routes = { ...signedIn, "GET /resumes": () => new Promise((resolve) => (answer = resolve)) };
  const { root, done } = await open({ routes, wait: false });
  expect(root.textContent).not.toContain("Waking the server");
  await jest.advanceTimersByTimeAsync(3000);
  expect(root.textContent).toContain("Waking the server… The first request after a quiet spell can take up to a minute.");
  answer(reply(200, resumes));
  await done;
  expect(root.textContent).not.toContain("Waking the server");
  expect(byLabel(root, "Job title").value).toBe("Junior Backend Developer");
});

test("Log out forgets the token and shows the log-in view", async () => {
  const chrome = fakeChrome();
  const { root } = await open({ chrome });
  await press(button(root, "Log out"));
  expect(chrome.store.has("token")).toBe(false);
  expect(heading(root)).toBe("Log in");
  expect(button(root, "Log out")).toBeUndefined();
});

test("unreadable page: a tab with no text at all, like the PDF viewer", async () => {
  const blank = { url: "https://x.my/cv.pdf", blocks: [], selection: "", text: "" };
  const { root, server } = await open({ chrome: fakeChrome({ page: blank }) });
  expect(root.textContent).toContain("This page can't be read. Open a job post and try again.");
  expect(server.calls).toHaveLength(0);
});

test("a fill-in the server refuses shows the server's message, not a highlight that isn't there", async () => {
  const detail = [{ loc: ["body", "text"], msg: "Value error, Paste at most 50,000 characters." }];
  const routes = { ...signedIn, "POST /jobs/extract": reply(422, { detail }) };
  const { root } = await open({ chrome: fakeChrome({ page: plainPage }), routes });
  await press(button(root, "Fill in the details"));
  expect(root.textContent).toContain("Paste at most 50,000 characters.");
  expect(root.textContent).not.toContain("Check the highlighted fields.");
});

test("a job saved from this tab is found again on reopening, even when its saved link differs", async () => {
  const gemini = "https://apply.example.my/fe";
  const extract = async () => reply(200, { title: "Frontend Developer", company: "Pasar Digital", location: "", url: gemini, description: "Build React screens.", source: "ai" });
  const chrome = fakeChrome({ page: plainPage });
  const first = await open({ chrome, routes: { ...signedIn, "POST /jobs/extract": extract } });
  await press(button(first.root, "Fill in the details"));
  await submit(first.root);
  expect(first.root.textContent).toContain("Saved to your tracker");

  const tracked = [{ id: 33, match: { id: 22 }, job: { url: gemini } }];
  const again = await open({ chrome, routes: { ...signedIn, "GET /applications": reply(200, tracked) } });
  expect(heading(again.root)).toBe("Already on your tracker");
  expect(link(again.root, "Open the application").href).toBe(`${SITE_URL}/applications/33`);
  expect(again.server.sent("POST /jobs")).toHaveLength(0);

  // Deleted on the site: the popup offers the form again.
  const gone = await open({ chrome, routes: signedIn });
  expect(byLabel(gone.root, "Job title").value).toBe("");
});
