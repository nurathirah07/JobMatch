import { collectPage } from "./collect.js";

/**
 * Chrome would not let the extension read the page (a chrome:// page, the Web Store), or the page has
 * nothing to read at all (the PDF viewer, a page that is only an image).
 */
export class PageUnreadable extends Error {
  constructor() {
    super("This page can't be read.");
  }
}

/** What collectPage read in the tab the user clicked the extension on. */
export async function readPage(chromeApi, tabId) {
  let results;
  try {
    results = await chromeApi.scripting.executeScript({ target: { tabId }, func: collectPage });
  } catch {
    throw new PageUnreadable();
  }
  const page = results?.[0]?.result;
  if (!page || !Array.isArray(page.blocks)) throw new PageUnreadable();
  if (!page.blocks.length && !page.selection && !page.text) throw new PageUnreadable();
  return page;
}

function withoutFragment(url) {
  return (url || "").split("#")[0];
}

/**
 * The application whose job was saved at one of these links, or null (M7 plan E5). `remembered` maps a
 * tab's link to the application saved from it, so a job whose saved link differs (filled in by Gemini,
 * edited, or left out) is still found; an application deleted on the site is not.
 */
export function findSaved(applications, urls, remembered = {}) {
  const wanted = new Set(urls.map(withoutFragment).filter(Boolean));
  const byLink = applications.find((application) => wanted.has(withoutFragment(application.job?.url)));
  if (byLink) return byLink;
  const ids = new Set([...wanted].map((url) => remembered[url]).filter((id) => id !== undefined));
  return applications.find((application) => ids.has(application.id)) ?? null;
}

/** `remembered` with the application saved from the tab at `url` added. */
export function rememberSaved(remembered, url, applicationId) {
  return { ...remembered, [withoutFragment(url)]: applicationId };
}

/** The text sent to fill-in: what the user selected, else the page's text. */
export function pageText(page) {
  return page.selection || page.text;
}

/** Saves the job, runs the match and adds it to the tracker as Saved. */
export async function saveAndMatch(api, { fields, resumeId }) {
  const job = await api.createJob(fields);
  const match = await api.createMatch(resumeId, job.id);
  const application = await api.createApplication(match.id);
  return { matchId: match.id, score: match.total_score, applicationId: application.id };
}
