import type { SectionKey } from "./types";

const UPLOAD_DATE = new Intl.DateTimeFormat("en-MY", { dateStyle: "medium" });

export function formatUploadDate(iso: string): string {
  return UPLOAD_DATE.format(new Date(iso));
}

const DAY = new Intl.DateTimeFormat("en-MY", { dateStyle: "medium", timeZone: "UTC" });

/** A calendar day (YYYY-MM-DD) as "11 Jan 2027". Read as UTC so no time zone moves it to another day. */
export function formatDay(day: string): string {
  return DAY.format(new Date(`${day}T00:00:00Z`));
}

const WEEK = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", timeZone: "UTC" });

/** The Monday a week starts on (YYYY-MM-DD) as "11 Jan". */
export function formatWeek(day: string): string {
  return WEEK.format(new Date(`${day}T00:00:00Z`));
}

export const SECTION_ORDER: SectionKey[] = ["skills", "education", "experience", "projects"];

export const SECTION_LABELS: Record<SectionKey, string> = {
  skills: "Skills",
  education: "Education",
  experience: "Experience",
  projects: "Projects",
};

const MALAYSIA_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur" });

/** Today in Malaysia as YYYY-MM-DD, the server's "today" for a date applied. */
export function todayInMalaysia(now: Date = new Date()): string {
  return MALAYSIA_DATE.format(now);
}
