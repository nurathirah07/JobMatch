export type User = {
  id: number;
  name: string;
  email: string;
  target_role: string | null;
  key_skills: string[];
  created_at: string;
};

export type ProfileInput = { name: string; target_role: string | null; key_skills: string[] };

export type SectionKey = "skills" | "education" | "experience" | "projects";

export type Resume = {
  id: number;
  label: string;
  file_name: string;
  sections: Partial<Record<SectionKey, string>>;
  skills: string[];
  is_default: boolean;
  uploaded_at: string;
};

export type PersonalDetail = "ic_number" | "race" | "religion" | "age";

/** The format check (FR-13): facts only; FormatCheck writes the words. */
export type AtsReport = {
  file_type: "pdf" | "docx" | null;
  pages: number | null;
  images: number | null;
  tables: number | null;
  missing_sections: SectionKey[];
  has_cgpa: boolean;
  has_muet: boolean;
  has_spm_stpm: boolean;
  personal: PersonalDetail[];
};

export type ResumeDetail = Resume & { raw_text: string; ats: AtsReport | null };

export type Job = {
  id: number;
  title: string;
  company: string;
  location: string | null;
  url: string | null;
  raw_text: string;
  skills: string[];
  created_at: string;
};

export type JobInput = { title: string; company: string; location?: string; url?: string; text: string };

/** What POST /jobs/extract filled in; a detail the post does not give is "". Nothing is saved. */
export type JobExtract = { title: string; company: string; location: string; url: string; description: string; source: "page" | "ai" };

export type Match = {
  id: number;
  total_score: number;
  /** Null when the job names no known skill; the score then uses similarity and sections only. */
  keyword_score: number | null;
  similarity_score: number;
  section_score: number;
  matched: string[];
  missing: string[];
  sections_found: SectionKey[];
  resume: { id: number; label: string };
  job: { id: number; title: string; company: string; location: string | null; url: string | null };
  warning: string | null;
  /** The application saved for this job, if any. */
  application_id: number | null;
  /** Null until the user first asks for rewrite suggestions. */
  suggestions: Suggestion[] | null;
  created_at: string;
};

/** One rewritten resume bullet (FR-12). `added_keywords` are ticked skills the rewrite adds. */
export type Suggestion = { original: string; rewritten: string; added_keywords: string[] };

export type Stage = "saved" | "applied" | "interview" | "offer" | "rejected";

export type Application = {
  id: number;
  stage: Stage;
  /** Stays true once the application reached Interview or Offer. */
  responded: boolean;
  /** ISO date, YYYY-MM-DD. */
  date_applied: string | null;
  follow_up_date: string | null;
  contact_name: string | null;
  notes: string | null;
  updated_at: string;
  job: Match["job"];
  resume: Match["resume"] | null;
  match: { id: number; total_score: number } | null;
};

/** One resume version's sent applications (Applied or later) and how many got a response. */
export type ResumeStats = { resume_id: number; label: string; applications: number; responses: number };

export type WeekCount = { week_start: string; count: number };

/** GET /stats. Rates are 0 to 1, or null when nothing could be counted yet. */
export type Stats = {
  total: number;
  by_stage: Record<Stage, number>;
  response_rate: number | null;
  offer_rate: number | null;
  interview_to_offer: number | null;
  average_score: number | null;
  follow_ups_due: Application[];
  overdue: Application[];
  stale: Application[];
  by_resume: ResumeStats[];
  /** Applications sent in each of the last 8 Monday-to-Sunday weeks, oldest first. */
  weekly: WeekCount[];
};

/** Tracker filters (FR-18); a filter that is not set is left out of the request. */
export type ApplicationFilters = Partial<{ company: string; stage: Stage; from: string; to: string }>;

export type ApplicationPatch = Partial<{
  stage: Stage;
  date_applied: string | null;
  follow_up_date: string | null;
  contact_name: string | null;
  notes: string | null;
}>;
