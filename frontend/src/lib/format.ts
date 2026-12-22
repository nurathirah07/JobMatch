import type { SectionKey } from "./types";

const UPLOAD_DATE = new Intl.DateTimeFormat("en-MY", { dateStyle: "medium" });

export function formatUploadDate(iso: string): string {
  return UPLOAD_DATE.format(new Date(iso));
}

export const SECTION_ORDER: SectionKey[] = ["skills", "education", "experience", "projects"];

export const SECTION_LABELS: Record<SectionKey, string> = {
  skills: "Skills",
  education: "Education",
  experience: "Experience",
  projects: "Projects",
};
