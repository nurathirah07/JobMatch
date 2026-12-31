const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_PASSWORD_BYTES = 72; // bcrypt's limit, checked by the server too

type RegisterValues = { name: string; email: string; password: string; confirmPassword: string };
type LoginValues = { email: string; password: string };

function emailError(email: string): string | undefined {
  return EMAIL_PATTERN.test(email.trim()) ? undefined : "Enter a valid email address.";
}

function newPasswordError(password: string): string | undefined {
  if (password.length < 8) return "Use at least 8 characters.";
  if (password.length > 64) return "Use 64 characters or fewer.";
  if (new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES) {
    return "This password is too long. Use fewer special characters.";
  }
  return undefined;
}

function compact<K extends string>(errors: Record<K, string | undefined>): Partial<Record<K, string>> {
  return Object.fromEntries(Object.entries(errors).filter(([, message]) => message)) as Partial<Record<K, string>>;
}

export function validateRegister(values: RegisterValues): Partial<Record<keyof RegisterValues, string>> {
  return compact({
    name: values.name.trim() ? undefined : "Enter your name.",
    email: emailError(values.email),
    password: newPasswordError(values.password),
    confirmPassword: values.confirmPassword === values.password ? undefined : "Passwords do not match.",
  });
}

export function validateLogin(values: LoginValues): Partial<Record<keyof LoginValues, string>> {
  return compact({
    email: emailError(values.email),
    password: values.password ? undefined : "Enter your password.",
  });
}

const RESUME_EXTENSIONS = ["pdf", "docx"];

export function validateResumeFile(file: File, maxMb = 5): string | null {
  const extension = file.name.includes(".") ? file.name.split(".").pop()!.toLowerCase() : "";
  if (!RESUME_EXTENSIONS.includes(extension)) return "Upload a PDF or DOCX file.";
  if (file.size === 0) return "This file is empty.";
  if (file.size > maxMb * 1024 * 1024) return `The file is larger than ${maxMb} MB.`;
  return null;
}

const URL_PATTERN = /^https?:\/\/\S+$/i;
const MAX_JOB_TEXT = 20000; // the server checks the same limit

type JobValues = { title: string; company: string; location: string; url: string; text: string; resumeId: string };

function jobTextError(text: string): string | undefined {
  const trimmed = text.trim();
  if (!trimmed) return "Paste the job description.";
  if (trimmed.length > MAX_JOB_TEXT) return "The job description is too long. Paste at most 20,000 characters.";
  return undefined;
}

export function validateJob(values: JobValues): Partial<Record<keyof JobValues, string>> {
  const url = values.url.trim();
  return compact({
    title: values.title.trim() ? undefined : "Enter the job title.",
    company: values.company.trim() ? undefined : "Enter the company name.",
    location: undefined,
    url: !url || URL_PATTERN.test(url) ? undefined : "Enter a link that starts with http:// or https://.",
    text: jobTextError(values.text),
    resumeId: values.resumeId ? undefined : "Choose a resume.",
  });
}

type ApplicationValues = { contact_name: string; notes: string };

function lengthError(value: string, max: number): string | undefined {
  return value.trim().length > max ? `Use at most ${max} characters.` : undefined;
}

/** The server's limits for an application's free text (M3 plan Task 2). */
export function validateApplication(values: ApplicationValues): Partial<Record<keyof ApplicationValues, string>> {
  return compact({
    contact_name: lengthError(values.contact_name, 200),
    notes: lengthError(values.notes, 5000),
  });
}

type ProfileValues = { name: string; target_role: string; key_skills: string };

const MAX_KEY_SKILLS = 30;
const MAX_SKILL_LENGTH = 50;

/** Key skills typed as "Python, SQL": trimmed, with empty entries dropped. The server drops repeats. */
export function splitSkills(text: string): string[] {
  return text
    .split(",")
    .map((skill) => skill.trim())
    .filter(Boolean);
}

export function validateProfile(values: ProfileValues): Partial<Record<keyof ProfileValues, string>> {
  const skills = splitSkills(values.key_skills);
  let skillsError: string | undefined;
  if (skills.some((skill) => skill.length > MAX_SKILL_LENGTH)) skillsError = `Keep each skill under ${MAX_SKILL_LENGTH} characters.`;
  else if (new Set(skills.map((skill) => skill.toLowerCase())).size > MAX_KEY_SKILLS) skillsError = `List up to ${MAX_KEY_SKILLS} skills.`;
  return compact({
    name: values.name.trim() ? undefined : "Enter your name.",
    target_role: lengthError(values.target_role, 100),
    key_skills: skillsError,
  });
}

/** A resume's new name, or the message to show under the field. */
export function validateResumeName(label: string): string | undefined {
  return label.trim() ? undefined : "Enter a name for this resume.";
}
