# Save to JobMatch (Chrome extension)

On a job post, click the extension to save the job to your JobMatch tracker and see how well your resume matches. The extension covers requirement FR-22.

1. The popup reads the job post in the tab you clicked it on.
2. You check the job title, company, location, link and description, and pick a resume. Your default resume is selected.
3. **Save and match** saves the job, runs the match and adds the job to your tracker as Saved. The popup shows the score, with links to the match result and the application on the site.

If the job at this link, or a job you saved from this page, is already on your tracker, the popup says so and saves nothing.

## How it reads a page

- Many job sites embed the job as schema.org `JobPosting` data for search engines. The extension reads that data with the same rules as the site's link fill-in (`backend/app/services/job_page.py`).
- A page without that data shows an empty form. **Fill in the details** sends your selected text to JobMatch, or if nothing is selected, the page's text without menus, headers and footers. JobMatch asks Google Gemini to read the details. Nothing goes to Gemini until you press the button.

## Permissions

| Permission | Why |
|---|---|
| `activeTab` | Lets the extension read the tab you clicked it on, and only that tab, only at that moment |
| `scripting` | Runs the one function that reads that tab (`src/collect.js`) |
| `storage` | Keeps your login token on this computer (it expires after 24 hours; **Log out** removes it), and which page each job was saved from, so the popup knows the job is already on your tracker |

The extension has no host permissions and no content scripts, so it never runs on pages on its own. It sends requests only to the JobMatch API.

## Load it in Chrome or Edge

1. Open `chrome://extensions` (in Edge, `edge://extensions`).
2. Turn on **Developer mode**.
3. Choose **Load unpacked** and select this `extension` folder.
4. Pin **Save to JobMatch** to the toolbar, then click it on a job post and log in with your JobMatch account.

## Extension ID and CORS

The public key in `manifest.json` fixes the extension's ID: `hlpoobgnlijoonjbgafeieliigggkcki`. The backend accepts requests from the extension only when its `CORS_ORIGINS` setting lists this address, separated by a comma from the site's:

```
CORS_ORIGINS=https://jobmatch-dusky-tau.vercel.app,chrome-extension://hlpoobgnlijoonjbgafeieliigggkcki
```

If the Chrome Web Store ever gives the extension a different ID, add that address too.

`src/config.js` points the extension at the live API and site. To try it against a local backend, load a copy whose `config.js` uses `http://localhost:8000` and `http://localhost:3000`, and add the extension's address to the local `CORS_ORIGINS`.

Firefox isn't supported. It gives every install its own random extension address, which the backend can't list in advance.

## Files

```
manifest.json     Manifest V3: permissions, popup, icons, key
popup.html        the popup page
popup.css         the site's design (frontend/DESIGN.md) in plain CSS, light and dark
src/popup.js      the popup's views and flow
src/collect.js    reads the clicked tab (runs inside that tab)
src/jobposting.js reads a JobPosting and turns HTML into text
src/api.js        the JobMatch API client
src/flow.js       save, match and track; already-saved check
src/config.js     API and site addresses, extension ID
tools/            extension-id.js, for tests
test/             Jest tests and three made-up job pages
fonts/, icons/    Overpass (SIL Open Font License) and the logo mark
```

## Tests

```
cd extension
npm install
npm test
```

The tests run on Jest with jsdom, using fakes for Chrome's APIs and the server.
