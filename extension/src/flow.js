import { collectPage } from "./collect.js";

/** Chrome would not let the extension read the page: a chrome:// page, the Web Store, the PDF viewer. */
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
  return page;
}

function withoutFragment(url) {
  return (url || "").split("#")[0];
}

/** The application whose job was saved at one of these links, or null (M7 plan E5). */
export function findSaved(applications, urls) {
  const wanted = new Set(urls.map(withoutFragment).filter(Boolean));
  return applications.find((application) => wanted.has(withoutFragment(application.job?.url))) ?? null;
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
