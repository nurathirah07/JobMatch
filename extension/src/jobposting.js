import { collectPage } from "./collect.js";

// What a job can hold, as the server cuts fill-in fields (backend/app/routers/jobs.py).
export const MAX_FIELD = 200;
export const MAX_URL = 500;
export const MAX_DESCRIPTION = 20000;
// The most page text sent to fill-in: the server's MAX_PASTE, and the cut collectPage makes.
export const MAX_PAGE_TEXT = 50000;

/** HTML as text, one line per block. DOMParser runs no scripts, and collectPage leaves them out. */
export function htmlToText(html) {
  return collectPage(new DOMParser().parseFromString(html, "text/html")).text;
}

// The rules below copy the server's job_from_html, so the site's link fill-in and the extension
// read a page the same way (M7 plan E3).

function* postings(data) {
  if (Array.isArray(data)) {
    for (const item of data) yield* postings(item);
  } else if (data && typeof data === "object") {
    const kind = data["@type"];
    if (kind === "JobPosting" || (Array.isArray(kind) && kind.includes("JobPosting"))) yield data;
    yield* postings(data["@graph"] ?? []);
  }
}

function text(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) value = value.name ?? "";
  return typeof value === "string" || typeof value === "number" ? String(value).split(/\s+/).filter(Boolean).join(" ") : "";
}

function location(value) {
  const parts = [];
  for (const place of Array.isArray(value) ? value : [value]) {
    const address = place && typeof place === "object" ? (place.address ?? {}) : {};
    let candidates = [];
    if (typeof address === "string") candidates = [text(address)];
    else if (address && typeof address === "object") {
      candidates = [address.addressLocality, address.addressRegion, address.addressCountry].map(text);
    }
    for (const part of candidates) if (part && !parts.includes(part)) parts.push(part);
  }
  return parts.join(", ");
}

function description(value) {
  return typeof value === "string" && value.trim() ? htmlToText(value) : "";
}

/** The first JobPosting with a title or description in the page's JSON-LD blocks, or null. */
export function readJobPosting(blocks, pageUrl) {
  for (const block of blocks) {
    let data;
    try {
      data = JSON.parse(block);
    } catch {
      continue;
    }
    for (const posting of postings(data)) {
      const url = text(posting.url) || pageUrl;
      const fields = {
        title: text(posting.title).slice(0, MAX_FIELD),
        company: text(posting.hiringOrganization).slice(0, MAX_FIELD),
        location: location(posting.jobLocation).slice(0, MAX_FIELD),
        url: url.length <= MAX_URL ? url : "",
        description: description(posting.description).slice(0, MAX_DESCRIPTION),
      };
      if (fields.title || fields.description) return fields;
    }
  }
  return null;
}
