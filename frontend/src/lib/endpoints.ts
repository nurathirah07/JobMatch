import { apiFetch, setToken } from "./api";
import type { Resume, ResumeDetail, User } from "./types";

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

export function deleteResume(id: number): Promise<void> {
  return apiFetch<void>(`/resumes/${id}`, { method: "DELETE" });
}
