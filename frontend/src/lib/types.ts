export type User = {
  id: number;
  name: string;
  email: string;
  target_role: string | null;
  created_at: string;
};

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

export type ResumeDetail = Resume & { raw_text: string };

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
  created_at: string;
};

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

export type ApplicationPatch = Partial<{
  stage: Stage;
  date_applied: string | null;
  contact_name: string | null;
  notes: string | null;
}>;
