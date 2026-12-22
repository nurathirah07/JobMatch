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
