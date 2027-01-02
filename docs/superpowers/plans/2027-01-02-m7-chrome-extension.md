# M7: Chrome Extension "Save to JobMatch" — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On a job post, one click on the extension reads the job, lets the user check the fields, then saves the job, runs the match and adds it to the Tracker as Saved, showing the score.

**Architecture:** A Manifest V3 extension in `extension/`, written in plain JavaScript modules with no bundler and no runtime packages. The popup injects one self-contained function into the active tab to collect the page's JSON-LD blocks, selected text and visible text. It reads the `JobPosting` with the same rules as the backend's `job_page.py`, and calls the existing FastAPI endpoints with the user's token. The only backend change is allowing the extension's fixed origin in `CORS_ORIGINS`.

**Tech Stack:** Chrome Manifest V3 (`activeTab`, `scripting`, `storage`); JavaScript ES modules; Jest 30 with jsdom (dev only, same versions as `frontend/`); FastAPI and pytest for the CORS test.

**Spec:** [docs/requirements.md](../../requirements.md) (FR-22, NFR-02, NFR-03, NFR-04, NFR-06). Roadmap: [2026-12-22-jobmatch-roadmap.md](2026-12-22-jobmatch-roadmap.md) (D10, D11, M7 section). Design rules: [frontend/DESIGN.md](../../../frontend/DESIGN.md). Server rules mirrored: `backend/app/services/job_page.py`, `backend/app/routers/jobs.py`.

## Decisions (E)

| # | Decision | Why |
|---|---|---|
| E1 | Build M7 now, before M6. | Asked for on Jan 2. |
| E2 | Plain JavaScript ES modules, no bundler, no runtime packages. Tests run on Jest 30 in ESM mode (`node --experimental-vm-modules`) with jsdom, as dev packages in `extension/package.json` only. | The spec names JavaScript for the extension and Jest for frontend tests. Nothing needs building before loading the extension unpacked. |
| E3 | `readJobPosting` copies the backend's rules exactly: walk lists and `@graph`; `@type` may be a string or a list; take the first posting with a title or description; an object's text is its `name`; location joins `addressLocality`, `addressRegion` and `addressCountry` without repeats; `url` comes from the posting, else the page; the description's HTML becomes text with one line per block. Limits follow `jobs.py`: title, company and location 200 characters, description 20,000. | The site's link fill-in and the extension then read the same page the same way. |
| E4 | Without a `JobPosting`, the popup sends nothing on its own. It shows the empty form and a "Fill in with Gemini" button with the note *"The page text goes to Google Gemini to read the details."* The button sends the selected text if there is any. Otherwise it sends the page's visible text, without `script, style, noscript, template, svg, nav, header, footer`, cut to 50,000 characters (`MAX_PASTE`, same as the server's `page_text`). The roadmap said 20,000. | A page may hold other people's details, such as a feed or messages, and on the site fill-in is a click too. Cost if wrong: a slower Gemini call on a very long page. |
| E5 | Before showing the form, the popup lists the user's applications and compares each job's `url` with the tab URL and the posting's `url`, both with the `#fragment` removed. A match shows "Already on your tracker" with a link, and nothing is saved again. | Each `POST /jobs` makes a new job, so a second click would otherwise make a second card. Cost: one list request per opening. |
| E6 | A fixed extension ID comes from a `key` in `manifest.json`: an RSA-2048 public key made once with `node:crypto`. The private key is thrown away and never written to the repository. The ID is the first 32 hex characters of SHA-256 over the key's DER bytes, with 0–f mapped to a–p, and a test pins it. If the Chrome Web Store later assigns another ID, it becomes a second entry in `CORS_ORIGINS`. | One stable `chrome-extension://<id>` origin for CORS. Publishing is optional (roadmap 3.2). |
| E7 | Chrome and Edge only. | FR-22 names Chrome. Firefox gives each install its own random `moz-extension://` origin, which CORS cannot list. |
| E8 | The popup is 360 px wide and follows DESIGN.md. Its CSS variables are copied from `frontend/src/app/globals.css` for light and dark. Overpass is bundled as a variable `woff2` with its OFL licence, copied once from the `@fontsource-variable/overpass` npm package, which is not kept. | An extension page can't use `next/font`. Loading Google Fonts would call Google from every popup. |
| E9 | Requests time out after 90 s. After 3 s, the popup shows the site's text: *"Waking the server… The first request after a quiet spell can take up to a minute."* | The free Render server took 76 s to wake in M3. |
| E10 | `extension/src/config.js` holds the live `API_URL` and `SITE_URL`. The local check uses a temporary copy pointing at `localhost`. | No build step (E2). |
| E11 | A successful save creates the application with `POST /applications {match_id}`, which gives stage Saved. The popup shows the score and links that open the Match result and Application pages in new tabs. | Roadmap M7. |
| E12 | The popup logs in with `POST /auth/login` and keeps the token in `chrome.storage.local`. "Log out" removes it. A 401 with a kept token removes it and shows the login form with *"Your session ended. Log in again."* | Tokens expire after 24 h (NFR-02). |
| E13 | Adding the extension's origin to Render's `CORS_ORIGINS` is a hosting change, so I ask the user before making it (Task 8). | Standing rule. |

## Global Constraints

- The manifest asks for exactly `activeTab`, `scripting` and `storage`, with no `host_permissions` and no `content_scripts`.
- The extension never calls Gemini or any host except `API_URL`. Every request goes through FastAPI.
- Page data is untrusted. It is never written with `innerHTML`, only through `textContent` or an input's `value`. JSON-LD description HTML is read with `DOMParser`, which runs no scripts.
- Copy matches the site: sentence case, no exclamation marks, and errors that say what to do. Reuse the site's strings wherever they say the same thing:
  - network: *"Cannot reach the server. Check your connection and try again."*
  - generic: *"Something went wrong. Please try again."*
  - `validateJob` messages from `frontend/src/lib/validation.ts`;
  - the backend's `detail` text, shown as is.
- Colours, type and spacing go through the CSS variables copied from `globals.css` (E8). No other colour literals.
- The private key, tokens and passwords never enter the repository or the logs.
- Tests: `npm test` in `extension/`, and `pytest` in `backend/`.

## Review Focus

1. **A second click on the same job**, or reopening the popup there, shows "Already on your tracker" and never makes a second card. Test: Task 5 `findSaved`, Task 6 "already saved view".
2. **An expired token while the popup is open** returns the user to the login form with "Your session ended. Log in again.", not a raw 401. Test: Task 4 `onUnauthorized`, Task 6 "expired session".
3. **Pages the extension can't read** (`chrome://`, the Chrome Web Store, the PDF viewer, `file://` without access) show *"This page can't be read. Open a job post and try again."*, not a blank popup. Test: Task 5 `readPage` rejects with `PageUnreadable`, Task 6 "unreadable page".
4. **Markup in a job's fields**, such as `<img src=x onerror=alert(1)>` in a title or description, appears as plain text. Test: Task 3 "markup stays text", Task 6 "fields are set as text".
5. **A sleeping server** shows the waking notice after 3 s and still succeeds within 90 s. Test: Task 4 `timeoutMs` and `onSlow`, Task 6 "waking notice".

---

### Task 1: Extension skeleton, fixed ID and test setup

**Files:**
- Create: `extension/manifest.json`, `extension/package.json`, `extension/jest.config.js`, `extension/src/config.js`, `extension/src/extension-id.js`, `extension/icons/icon-16.png`, `icon-32.png`, `icon-48.png`, `icon-128.png`, `extension/fonts/overpass-latin-wght-normal.woff2`, `extension/fonts/OFL.txt`, `extension/.gitignore` (`node_modules/`, `*.pem`)
- Test: `extension/test/manifest.test.js`

**Interfaces:**
- Produces: `extensionId(publicKeyBase64: string): string` in `src/extension-id.js`; `API_URL`, `SITE_URL` in `src/config.js`.

- [ ] **Step 1:** Write `test/manifest.test.js`:
  - `manifest_version` is 3; `permissions` deep-equals `["activeTab", "scripting", "storage"]`; `host_permissions` and `content_scripts` are undefined; `action.default_popup` is `"popup.html"`; every icon path exists on disk.
  - `extensionId(manifest.key)` matches `/^[a-p]{32}$/` and equals `EXTENSION_ID` from `config.js`. Chrome's own ID for the loaded extension is checked in Task 7.
  - `API_URL` is `"https://jobmatch-api-1pu7.onrender.com"` and `SITE_URL` is `"https://jobmatch-dusky-tau.vercel.app"`.
- [ ] **Step 2:** Run `npm test` in `extension/`. Expected: FAIL (no manifest).
- [ ] **Step 3:** Create the files.
  - `package.json`: `"type": "module"`, private, with `"test": "node --experimental-vm-modules node_modules/jest/bin/jest.js"`. Dev dependencies: `jest` and `jest-environment-jsdom` at `^30.5.2`.
  - Make the key with `crypto.generateKeyPairSync("rsa", { modulusLength: 2048 })` and export the public key as SPKI DER in base64 into `manifest.key`. Don't save the private key.
  - `config.js` also exports `EXTENSION_ID`.
  - Draw the icons from the site's logo mark (`frontend/src/components/Logo.tsx`) rendered in headless Chrome at 16, 32, 48 and 128 px.
  - Manifest name "Save to JobMatch", version `0.1.0`, description "Save the job post you are reading to your JobMatch tracker and see how well your resume matches."
- [ ] **Step 4:** Run `npm install` then `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(extension): manifest, fixed ID and test setup`.

### Task 2: Backend allows the extension's origin

**Files:**
- Modify: `backend/.env.example` (a comment: add `chrome-extension://<EXTENSION_ID>` to `CORS_ORIGINS`, comma-separated)
- Test: `backend/tests/test_health.py`

**Interfaces:**
- Consumes: `EXTENSION_ID` from Task 1.

- [ ] **Step 1:** Add `test_cors_allows_the_extension_origin`. With settings `cors_origins="http://localhost:3000,chrome-extension://<EXTENSION_ID>"`, an `OPTIONS /auth/login` preflight from that origin with `Access-Control-Request-Method: POST` returns 200 with `access-control-allow-origin` equal to the origin. A preflight from `chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa` gets no allow-origin header. Build the app the same way the existing CORS test does.
- [ ] **Step 2:** Run `pytest tests/test_health.py -q`. Expected: PASS if `cors_origin_list` already handles it. If it passes first time, note in the ledger that no code change was needed; the test pins the behaviour.
- [ ] **Step 3:** Update `.env.example`. Run the full `pytest -q`. Expected: all pass.
- [ ] **Step 4:** Commit `test(backend): CORS lets the extension in`.

### Task 3: Reading the page — `collectPage` and `readJobPosting`

**Files:**
- Create: `extension/src/collect.js`, `extension/src/jobposting.js`
- Test: `extension/test/jobposting.test.js`, with fictional fixtures `extension/test/fixtures/posting.html` (one `JobPosting`), `several-blocks.html` (broken JSON, an `Organization`, then a `JobPosting` inside `@graph` with `@type: ["JobPosting"]`, a `jobLocation` list and an HTML description) and `no-posting.html` (a `nav`, a `header` and an article with the job text, with no JSON-LD).

**Interfaces:**
- Produces:
  - `collectPage(): { url: string, blocks: string[], selection: string, text: string }`. It is self-contained, with no imports and no outer variables, because it is injected with `chrome.scripting.executeScript({ func })`. `text` follows E4's rules and the 50,000 cut.
  - `readJobPosting(blocks: string[], pageUrl: string): JobFields | null`, where `JobFields = { title, company, location, url, description }`, all strings, following E3.
  - `htmlToText(html: string): string`.
  - Constants `MAX_FIELD = 200`, `MAX_DESCRIPTION = 20000`, `MAX_PAGE_TEXT = 50000`.

- [ ] **Step 1:** Write the tests. Load each fixture into `document` and call `collectPage()`.
  - `posting.html` gives title, company, location `"Kuala Lumpur, Wilayah Persekutuan, MY"`, the posting's `url`, and a description with its paragraphs on separate lines.
  - `several-blocks.html` skips the broken block and the `Organization`, reads the `@graph` posting, and joins two locations without repeats.
  - `no-posting.html` gives `readJobPosting` → `null`, and `collectPage().text` contains the article text but not the nav or header text.
  - With a selection made by `window.getSelection().selectAllChildren(article)`, `selection` is the article text.
  - "markup stays text": a title of `<img src=x onerror=alert(1)>` comes back as that literal text, and a description's `<script>` content isn't in the output.
  - A 60,000-character page gives `text.length === 50000`. A 30,000-character description is cut to 20,000, and a 300-character title to 200.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL (modules missing).
- [ ] **Step 3:** Implement. `htmlToText` uses `new DOMParser().parseFromString(html, "text/html")` and the server's block-tag rule (one line per block element, spaces tidied).
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(extension): read the job post on the page`.

### Task 4: API client

**Files:**
- Create: `extension/src/api.js`
- Test: `extension/test/api.test.js`

**Interfaces:**
- Produces:
  - `createApi({ baseUrl, getToken, onUnauthorized, onSlow, fetchImpl = fetch, timeoutMs = 90000, slowMs = 3000 })`, returning `{ login(email, password) → token, listResumes(), listApplications(), extractJob(text) → JobExtractOut, createJob(fields) → {id}, createMatch(resumeId, jobId) → {id, total_score}, createApplication(matchId) → {id} }`;
  - `class ApiError extends Error { status }`.

- [ ] **Step 1:** Write the tests with a fake `fetchImpl`:
  - `login` posts form-encoded `username` and `password` to `/auth/login` and returns `access_token`.
  - Other calls send `Authorization: Bearer <token>`.
  - `createJob({ title, company, location, url, description })` posts `{ title, company, location, url, text: description }`.
  - A 4xx or 5xx reply throws `ApiError` with the `detail` string. For a 422 list, the message is `"Check the highlighted fields."`.
  - A fetch rejection throws `ApiError(0, "Cannot reach the server. Check your connection and try again.")`.
  - A 401 on a non-`/auth/` path calls `onUnauthorized` once.
  - With fake timers, `onSlow(true)` fires at 3,000 ms and `onSlow(false)` when the request settles.
  - A request still open at 90,000 ms is aborted and throws the network error.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement. Use an `AbortController` for the timeout. The messages match `frontend/src/lib/api.ts`.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(extension): API client with timeout and waking notice`.

### Task 5: The save flow

**Files:**
- Create: `extension/src/flow.js`
- Test: `extension/test/flow.test.js`

**Interfaces:**
- Consumes: `collectPage` and `readJobPosting` (Task 3), and `createApi`'s methods (Task 4).
- Produces:
  - `readPage(chromeApi, tabId): Promise<{ url, blocks, selection, text }>`. It calls `chromeApi.scripting.executeScript({ target: { tabId }, func: collectPage })` and returns `results[0].result`. Any throw, or a missing result, rejects with `class PageUnreadable extends Error`.
  - `findSaved(applications, urls: string[]): Application | null`, comparing `job.url` with each URL with the `#fragment` removed.
  - `saveAndMatch(api, { fields, resumeId }): Promise<{ matchId, score, applicationId }>`. It calls `createJob`, then `createMatch`, then `createApplication`, in that order.
  - `pageText(page): string`, which returns the selection if it isn't empty, else the text.

- [ ] **Step 1:** Write the tests with a mocked API and a fake `chromeApi`:
  - `saveAndMatch` calls the three methods in order with each returned ID, and returns `{ matchId, score: total_score, applicationId }`.
  - If `createMatch` throws, `createApplication` isn't called and the error passes through.
  - `findSaved` finds `https://x.my/job/1` when given `https://x.my/job/1#apply`, and returns `null` for another path.
  - `readPage` rejects with `PageUnreadable` when `executeScript` throws `"Cannot access a chrome:// URL"`, and when the result is `undefined`.
  - `pageText` prefers the selection.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(extension): save, match and track in one flow`.

### Task 6: Popup

Before this task: `ui-consistency:finding-patterns` writes the popup's checklist into this plan's workspace. It is a new kind of page with no member in its own technology, so its roles (form field, primary button, alert, text link, page title, logo mark) are counted in the web app, and its values come from `globals.css` and DESIGN.md. Calibrate the checker once, then have a separate agent check the popup against the checklist.

**Files:**
- Create: `extension/popup.html`, `extension/popup.css`, `extension/src/popup.js`
- Test: `extension/test/popup.test.js`

**Interfaces:**
- Consumes: everything above.
- Produces: `startPopup({ root, chromeApi, fetchImpl = fetch })`. It takes a `chromeApi` with `tabs.query`, `scripting.executeScript` and `storage.local`, and builds its API client with `fetchImpl`, so tests can pass fakes for both. `popup.js` calls it with `chrome` on `DOMContentLoaded`.

**Views and their exact copy**, in one 360 px column with the logo mark and the title "Save to JobMatch" (h1):

| View | Shows |
|---|---|
| Log in | fields "Email" and "Password"; button "Log in"; link "Create an account" → `SITE_URL/register`. Messages: "Enter a valid email address.", "Enter your password.", the server's `detail` on a failure, and "Your session ended. Log in again." after a 401 |
| Reading | "Reading this page…" |
| Unreadable | "This page can't be read. Open a job post and try again." |
| No resume | "Upload a resume on JobMatch first." and the link "Go to My Resumes" → `SITE_URL/resumes` |
| Already saved | "Already on your tracker" and the link "Open the application" → `SITE_URL/applications/{id}` |
| Form | fields "Job title", "Company", "Location (optional)", "Link (optional)", "Job description" (textarea) and "Resume" (select, default selected); button "Save and match". Without a posting, the form is empty and "Fill in with Gemini" (secondary) sits above it with E4's note; after a fill-in, the note "Check the details before you save." `validateJob` messages are shown under each field |
| Saved | "Saved to your tracker", "Match score {n} of 100", and the links "Open the match result" → `SITE_URL/match/{id}` and "Open the application", both `target="_blank"` |
| Any view | the waking notice (E9); "Log out" in the footer when logged in; API errors in an alert with `role="alert"` |

- [ ] **Step 1:** Write the tests in jsdom with fakes:
  - no token → the login view; valid login → stores the token and moves on; bad email → the field error without a request;
  - "expired session": a 401 during loading → login view with "Your session ended. Log in again." and the token removed;
  - "unreadable page": `executeScript` throws → the unreadable view;
  - no resumes → the no-resume view with the link;
  - "already saved view": `findSaved` hit → the already-saved view, and `createJob` never called;
  - posting page → the form filled in and the default resume selected;
  - "fields are set as text": a title with `<img src=x onerror=alert(1)>` leaves the DOM with no `img` element, and the input's value is the literal text;
  - no posting → empty form with "Fill in with Gemini", and no `extractJob` call until it's clicked; clicking it sends `pageText(page)` and fills the fields;
  - "Save and match" with an empty title → "Enter the job title." and no request; valid → the saved view with "Match score 72 of 100" and the right links;
  - "waking notice": a request open for 3 s shows it, and it hides when the request settles;
  - "Log out" removes the token and shows the login view.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement. Build views with `document.createElement` and `textContent` only. `popup.css` copies the light and dark variables from `globals.css`, uses `@font-face` for the bundled Overpass, and uses control and card radii of 8 and 12 px. Focus rings follow the site.
- [ ] **Step 4:** Run `npm test`. Expected: PASS. Run `audit_ui` (taste MCP) on `popup.html`, `popup.css` and `src/popup.js`, and fix the high and medium findings. Then the checker's pass, with at most two rounds of fixes.
- [ ] **Step 5:** Commit `feat(extension): popup to log in, check the job and save it`.

### Task 7: Docs and local check

**Files:**
- Create: `extension/README.md` (what it does, the permissions and why, load unpacked in 4 steps, the extension ID and the `CORS_ORIGINS` line, privacy: only the page you click it on is read, and page text goes to Gemini only after "Fill in with Gemini")
- Modify: `README.md` (the extension in the architecture and the repository layout), `extension/test/manifest.test.js`

- [ ] **Step 1:** Write the docs. Add to the manifest test: `extension/README.md` contains `EXTENSION_ID`. Run `npm test`. Expected: PASS.
- [ ] **Step 2: Local check.** Run the backend on 8001 with `DATABASE_URL=sqlite:///./jobmatch.db` and `CORS_ORIGINS=http://localhost:3001,chrome-extension://<EXTENSION_ID>`. Copy the extension to the scratchpad, pointing `config.js` at `http://localhost:8001` and `http://localhost:3001`. Load it in Chromium with Playwright's `launchPersistentContext`, using `--disable-extensions-except` and `--load-extension`. Serve the three fixtures on a local port.
  - The ID Chrome gives the loaded extension equals `EXTENSION_ID`, which proves E6's formula.
  - On `posting.html`: log in as the demo, see the form filled in, save, and see a score. The application appears in `GET /applications` with stage `saved`. A second opening shows "Already on your tracker".
  - On `no-posting.html`: the form is empty and no fill-in request is sent before the click.
  - Expected: all pass. Reseed the local demo afterwards.
- [ ] **Step 3:** Commit `docs(extension): README and load-unpacked steps`.

### Task 8: Deploy

- [ ] **Step 1:** With the user's OK (E13), set Render's `CORS_ORIGINS` to `https://jobmatch-dusky-tau.vercel.app,chrome-extension://<EXTENSION_ID>` and wait for the deploy to go live.
- [ ] **Step 2:** The user merges this plan's pull request into `main` (their decision). Only the backend test and docs deploy; the extension loads from the repository.
- [ ] **Step 3: Live check.** Load the real `extension/` unpacked in Chromium and open the local `posting.html`. Save it with the demo account against the live API. Expected: a score, and the card on the live Tracker. Reset the demo afterwards with `.\.venv\Scripts\python.exe -m scripts.seed_demo` (Neon).
