import { apiDownload, apiFetch, setToken, type Download } from "./api";
import type { Application, ApplicationFilters, ApplicationPatch, Job, JobExtract, JobInput, Match, Resume, ProfileInput, ResumeDetail, Stats, Suggestion, User } from "./types";

export async function login(email: string, password: string): Promise<void> {
  const body = new URLSearchParams({ username: email, password });
  const { access_token } = await apiFetch<{ access_token: string }>("/auth/login", { method: "POST", body });
  setToken(access_token);
}

export function register(input: { name: string; email: string; password: string }): Promise<User> {
  return apiFetch<User>("/auth/register", { method: "POST", json: input });
}

export function getMe(): Promise<User> {
  return apiFetch<User>("/me");
}

export function updateMe(input: ProfileInput): Promise<User> {
  return apiFetch<User>("/me", { method: "PUT", json: input });
}

export function deleteMe(): Promise<void> {
  return apiFetch<void>("/me", { method: "DELETE" });
}

export function listResumes(): Promise<Resume[]> {
  return apiFetch<Resume[]>("/resumes");
}

export function getResume(id: number): Promise<ResumeDetail> {
  return apiFetch<ResumeDetail>(`/resumes/${id}`);
}

export function uploadResume(file: File, label?: string): Promise<Resume> {
  const body = new FormData();
  body.append("file", file);
  if (label?.trim()) body.append("label", label.trim());
  return apiFetch<Resume>("/resumes", { method: "POST", body });
}

export function updateResume(id: number, patch: { label?: string; is_default?: true }): Promise<Resume> {
  return apiFetch<Resume>(`/resumes/${id}`, { method: "PATCH", json: patch });
}

export function deleteResume(id: number): Promise<void> {
  return apiFetch<void>(`/resumes/${id}`, { method: "DELETE" });
}

export function createJob(input: JobInput): Promise<Job> {
  return apiFetch<Job>("/jobs", { method: "POST", json: input });
}

/** Fills in a job from a pasted post or one link to it (M3 Task 12). */
export function extractJob(input: { text: string } | { url: string }): Promise<JobExtract> {
  return apiFetch<JobExtract>("/jobs/extract", { method: "POST", json: input, slowByDesign: true });
}

/** FR-12: Gemini rewrites resume bullets with only the skills the user ticked. */
export function requestSuggestions(matchId: number, skills: string[]): Promise<Suggestion[]> {
  return apiFetch<Suggestion[]>(`/match/${matchId}/suggestions`, { method: "POST", json: { skills }, slowByDesign: true });
}

export function createMatch(resumeId: number, jobId: number): Promise<Match> {
  return apiFetch<Match>("/match", { method: "POST", json: { resume_id: resumeId, job_id: jobId } });
}

export function getMatch(id: number): Promise<Match> {
  return apiFetch<Match>(`/match/${id}`);
}

export function listApplications(filters: ApplicationFilters = {}): Promise<Application[]> {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(filters)) if (value) query.set(name, value);
  const search = query.toString();
  return apiFetch<Application[]>(search ? `/applications?${search}` : "/applications");
}

export function getApplication(id: number): Promise<Application> {
  return apiFetch<Application>(`/applications/${id}`);
}

/** Saving a job that already has an application returns that application. */
export function createApplication(matchId: number): Promise<Application> {
  return apiFetch<Application>("/applications", { method: "POST", json: { match_id: matchId } });
}

export function updateApplication(id: number, patch: ApplicationPatch): Promise<Application> {
  return apiFetch<Application>(`/applications/${id}`, { method: "PATCH", json: patch });
}

export function deleteApplication(id: number): Promise<void> {
  return apiFetch<void>(`/applications/${id}`, { method: "DELETE" });
}

export function getStats(): Promise<Stats> {
  return apiFetch<Stats>("/stats");
}

export function exportApplications(): Promise<Download> {
  return apiDownload("/applications/export", "jobmatch-applications.csv");
}
