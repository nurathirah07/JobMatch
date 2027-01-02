import { ApiError, createApi } from "./api.js";
import { API_URL, SITE_URL } from "./config.js";
import { findSaved, pageText, readPage, rememberSaved, saveAndMatch } from "./flow.js";
import { MAX_FIELD, MAX_URL, readJobPosting } from "./jobposting.js";

const TOKEN_KEY = "token";
/** Maps a tab's link to the application saved from it (see findSaved). */
const SAVED_KEY = "saved";

// The site's checks and messages (frontend/src/lib/validation.ts), so both say the same thing.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const URL_PATTERN = /^https?:\/\/\S+$/i;
const MAX_JOB_TEXT = 20000;
const WAKING = "Waking the server… The first request after a quiet spell can take up to a minute.";
const FILLED_FROM = {
  page: "Filled in from the page. Check the details, then press Save and match.",
  ai: "Filled in by Gemini. Check the details, then press Save and match.",
};
const GEMINI_NOTE = "The page text goes to Google Gemini to read the details.";
const SESSION_ENDED = "Your session ended. Log in again.";
const UNREADABLE = "This page can't be read. Open a job post and try again.";

let fieldCount = 0;

/** An element with attributes, listeners and children. Strings become text nodes: page data is never parsed as HTML. */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "className") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key === "value") node.value = value;
    else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2).toLowerCase(), value);
    else node.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of children.flat()) {
    if (child !== null && child !== undefined && child !== false) node.append(typeof child === "string" ? document.createTextNode(child) : child);
  }
  return node;
}

/** The site's reached stop (ui/Stop): a solid ring. */
const stop = () => el("span", { className: "stop", "aria-hidden": "true" });

/** The site's Alert: error is an alert; info and success are a status; success starts with a reached stop. */
function alert(tone, message) {
  return el("div", { className: `alert alert-${tone}`, role: tone === "error" ? "alert" : "status" }, tone === "success" ? stop() : null, el("div", {}, message));
}

/** The site's TextLink, opening the site in a new tab. */
function siteLink(text, path) {
  return el("a", { className: "text-link", href: `${SITE_URL}${path}`, target: "_blank", rel: "noopener" }, text);
}

/** The site's Button: primary, secondary or quiet. */
function button(text, { variant = "primary", type = "button", className = "", onClick } = {}) {
  return el("button", { type, className: `button button-${variant} ${className}`.trim(), onClick }, text);
}

function setLoading(target, loading) {
  target.disabled = loading;
  if (loading) target.setAttribute("aria-busy", "true");
  else target.removeAttribute("aria-busy");
  target.querySelector(".spinner")?.remove();
  if (loading) target.prepend(el("span", { className: "spinner", "aria-hidden": "true" }));
}

/** A slot that takes one message at a time and takes no space while empty. */
const slot = () => el("div", { className: "slot" });

/** The site's TextField and SelectField: label above, hint or error below, tied to the control. */
function field({ label, name, value = "", type = "text", hint, rows, maxLength, autocomplete, inputmode, options }) {
  fieldCount += 1;
  const id = `field-${name}-${fieldCount}`;
  const hintNode = hint ? el("p", { id: `${id}-hint`, className: "field-hint" }, hint) : null;
  const errorNode = el("p", { id: `${id}-error`, className: "field-error", hidden: true });
  let control;
  if (options) {
    control = el("select", { id, name, className: "control" }, options.map((option) => el("option", { value: option.value }, option.label)));
  } else if (rows) {
    control = el("textarea", { id, name, rows, className: "control control-multiline" });
  } else {
    control = el("input", { id, name, type, className: "control", maxlength: maxLength, autocomplete, inputmode });
  }
  control.value = value;

  function setError(message) {
    errorNode.textContent = message ?? "";
    errorNode.hidden = !message;
    if (hintNode) hintNode.hidden = Boolean(message);
    if (message) control.setAttribute("aria-invalid", "true");
    else control.removeAttribute("aria-invalid");
    const describedBy = message ? errorNode.id : hintNode?.id;
    if (describedBy) control.setAttribute("aria-describedby", describedBy);
    else control.removeAttribute("aria-describedby");
  }
  setError(undefined);
  control.addEventListener("input", () => setError(undefined));
  control.addEventListener("change", () => setError(undefined));

  const wrapper = el("div", { className: "field" }, el("label", { for: id, className: "field-label" }, label), control, hintNode, errorNode);
  return { name, wrapper, control, setError };
}

/** Shows each error under its field and puts focus on the first one; true when there was any. */
function showErrors(fields, errors) {
  let first = null;
  for (const item of fields) {
    item.setError(errors[item.name]);
    if (errors[item.name] && !first) first = item;
  }
  first?.control.focus();
  return first !== null;
}

/**
 * The popup: log in, read the clicked tab, check the job, then save it, match it and add it to the
 * tracker (M7 plan). `chromeApi` and `fetchImpl` are passed in so tests can use fakes.
 */
export async function startPopup({ root, chromeApi, fetchImpl = fetch }) {
  const storage = chromeApi.storage.local;
  const notice = el("div", { className: "slot" });
  const view = el("section", { className: "card" });
  const footer = el("footer", { className: "popup-footer" });
  root.append(notice, view, footer);

  const getToken = async () => (await storage.get(TOKEN_KEY))[TOKEN_KEY] ?? null;
  const api = createApi({
    baseUrl: API_URL,
    getToken,
    fetchImpl,
    onSlow: (slow) => notice.replaceChildren(...(slow ? [alert("info", WAKING)] : [])),
  });

  const show = (...children) => view.replaceChildren(...children);
  const heading = (...children) => el("h2", { className: "view-heading" }, ...children);
  const note = (...children) => el("p", { className: "muted-text" }, ...children);

  function setLoggedIn(loggedIn) {
    footer.replaceChildren(...(loggedIn ? [button("Log out", { variant: "quiet", onClick: logOut })] : []));
  }

  async function logOut() {
    await storage.remove(TOKEN_KEY);
    showLogin();
  }

  /** A 401 means the token expired (24 h): forget it and ask to log in again. True when handled. */
  async function sessionEnded(error) {
    if (!(error instanceof ApiError) || error.status !== 401) return false;
    await storage.remove(TOKEN_KEY);
    showLogin(SESSION_ENDED);
    return true;
  }

  function showLogin(message) {
    setLoggedIn(false);
    const email = field({ label: "Email", name: "email", type: "email", autocomplete: "email" });
    const password = field({ label: "Password", name: "password", type: "password", autocomplete: "current-password" });
    const messages = slot();
    if (message) messages.append(alert("info", message));
    const submit = button("Log in", { type: "submit", className: "submit" });

    const form = el("form", { novalidate: true, className: "form" }, email.wrapper, password.wrapper, submit);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      messages.replaceChildren();
      const address = email.control.value.trim();
      const errors = {
        email: EMAIL_PATTERN.test(address) ? undefined : "Enter a valid email address.",
        password: password.control.value ? undefined : "Enter your password.",
      };
      if (showErrors([email, password], errors)) return;
      setLoading(submit, true);
      try {
        const token = await api.login(address, password.control.value);
        await storage.set({ [TOKEN_KEY]: token });
        await loadJob();
      } catch (error) {
        setLoading(submit, false);
        const found = { email: error.fieldErrors?.username, password: error.fieldErrors?.password };
        if (!showErrors([email, password], found)) messages.replaceChildren(alert("error", error.message));
      }
    });

    show(heading("Log in"), messages, form, note("New here? ", siteLink("Create an account", "/register")));
  }

  async function loadJob() {
    setLoggedIn(true);
    show(el("p", { className: "muted-text", role: "status" }, "Reading this page…"));

    let page;
    try {
      const [tab] = await chromeApi.tabs.query({ active: true, currentWindow: true });
      page = await readPage(chromeApi, tab.id);
    } catch {
      show(note(UNREADABLE));
      return;
    }
    const found = readJobPosting(page.blocks, page.url);

    let resumes;
    let applications;
    try {
      [resumes, applications] = await Promise.all([api.listResumes(), api.listApplications()]);
    } catch (error) {
      if (await sessionEnded(error)) return;
      show(el("div", { className: "stack-start" }, alert("error", error.message), button("Try again", { variant: "secondary", onClick: loadJob })));
      return;
    }

    const remembered = (await storage.get(SAVED_KEY))[SAVED_KEY] ?? {};
    const saved = findSaved(applications, [page.url, found?.url], remembered);
    if (saved) {
      show(
        heading("Already on your tracker"),
        el("div", { className: "links" }, saved.match ? siteLink("Open the match result", `/match/${saved.match.id}`) : null, siteLink("Open the application", `/applications/${saved.id}`)),
      );
      return;
    }
    if (!resumes.length) {
      show(note("Upload a resume on JobMatch first. ", siteLink("Go to My Resumes", "/resumes")));
      return;
    }
    showForm(page, found, resumes);
  }

  function showForm(page, found, resumes) {
    const pageUrl = page.url.length <= MAX_URL ? page.url : "";
    const values = found ?? { title: "", company: "", location: "", url: pageUrl, description: "" };
    const defaultResume = resumes.find((resume) => resume.is_default) ?? resumes[0];

    const title = field({ label: "Job title", name: "title", value: values.title, maxLength: MAX_FIELD });
    const company = field({ label: "Company", name: "company", value: values.company, maxLength: MAX_FIELD });
    const location = field({ label: "Location (optional)", name: "location", value: values.location, maxLength: MAX_FIELD });
    const url = field({ label: "Link to the job post (optional)", name: "url", type: "url", inputmode: "url", value: values.url, maxLength: MAX_URL });
    const description = field({ label: "Job description", name: "description", rows: 6, hint: "Up to 20,000 characters", value: values.description });
    const resume = field({
      label: "Resume",
      name: "resumeId",
      value: String(defaultResume.id),
      options: resumes.map((item) => ({ value: String(item.id), label: item.is_default ? `${item.label} (default)` : item.label })),
    });
    const fields = [title, company, location, url, description, resume];
    const messages = slot();
    if (found) messages.append(alert("success", FILLED_FROM.page));
    const submit = button("Save and match", { type: "submit", className: "submit" });

    let fillRegion = null;
    if (!found) {
      const fillMessages = slot();
      const fillButton = button("Fill in the details", { variant: "secondary" });
      fillButton.addEventListener("click", async () => {
        fillMessages.replaceChildren();
        setLoading(fillButton, true);
        try {
          const filled = await api.extractJob(pageText(page));
          // As on the site: only what Gemini found replaces a field, and only those fields lose their errors.
          const given = { title: filled.title, company: filled.company, location: filled.location, url: filled.url, description: filled.description };
          for (const item of [title, company, location, url, description]) {
            if (!given[item.name]) continue;
            item.control.value = given[item.name];
            item.setError(undefined);
          }
          fillMessages.replaceChildren(alert("success", FILLED_FROM[filled.source] ?? FILLED_FROM.ai));
        } catch (error) {
          if (await sessionEnded(error)) return;
          // The fill-in has no field of its own to highlight, so a field error is shown as the message.
          const server = error.fieldErrors ?? {};
          fillMessages.replaceChildren(alert("error", server.text ?? server.body ?? error.message));
        } finally {
          setLoading(fillButton, false);
        }
      });
      fillRegion = el("div", { className: "fill-region" }, el("p", { className: "field-hint" }, GEMINI_NOTE), el("div", { className: "stack-start" }, fillMessages, fillButton));
    }

    const form = el("form", { novalidate: true, className: "form" }, messages, fillRegion, fields.map((item) => item.wrapper), submit);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      messages.replaceChildren();
      const text = description.control.value.trim();
      const link = url.control.value.trim();
      const errors = {
        title: title.control.value.trim() ? undefined : "Enter the job title.",
        company: company.control.value.trim() ? undefined : "Enter the company name.",
        url: !link || URL_PATTERN.test(link) ? undefined : "Enter a link that starts with http:// or https://.",
        description: !text
          ? "Paste the job description."
          : text.length > MAX_JOB_TEXT
            ? "The job description is too long. Paste at most 20,000 characters."
            : undefined,
        resumeId: resume.control.value ? undefined : "Choose a resume.",
      };
      if (showErrors(fields, errors)) return;

      setLoading(submit, true);
      try {
        const result = await saveAndMatch(api, {
          fields: {
            title: title.control.value.trim(),
            company: company.control.value.trim(),
            location: location.control.value.trim(),
            url: link,
            description: text,
          },
          resumeId: Number(resume.control.value),
        });
        const remembered = (await storage.get(SAVED_KEY))[SAVED_KEY] ?? {};
        await storage.set({ [SAVED_KEY]: rememberSaved(remembered, page.url, result.applicationId) });
        showSaved(result);
      } catch (error) {
        setLoading(submit, false);
        if (await sessionEnded(error)) return;
        const server = error.fieldErrors ?? {};
        const mapped = {
          title: server.title,
          company: server.company,
          location: server.location,
          url: server.url,
          description: server.text,
          resumeId: server.resume_id,
        };
        if (!showErrors(fields, mapped)) messages.replaceChildren(alert("error", error.message));
      }
    });

    show(form);
  }

  function showSaved({ matchId, score, applicationId }) {
    show(
      heading(stop(), "Saved to your tracker"),
      el(
        "p",
        { className: "score-line" },
        el("span", { className: "score-label" }, "Match score "),
        el("span", { className: "score" }, String(score)),
        el("span", { className: "score-label" }, " of 100"),
      ),
      el("div", { className: "links" }, siteLink("Open the match result", `/match/${matchId}`), siteLink("Open the application", `/applications/${applicationId}`)),
    );
  }

  if (await getToken()) await loadJob();
  else showLogin();
}

// In the extension's popup page only: tests import startPopup and pass fakes.
const popupRoot = typeof chrome !== "undefined" && chrome.storage ? document.getElementById("popup") : null;
if (popupRoot) startPopup({ root: popupRoot, chromeApi: chrome });
