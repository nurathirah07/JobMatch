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
  created_at: string;
};
