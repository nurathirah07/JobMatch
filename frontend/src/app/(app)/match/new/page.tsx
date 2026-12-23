"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";

import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { SelectField } from "@/components/ui/SelectField";
import { TextField } from "@/components/ui/TextField";
import { TextLink } from "@/components/ui/TextLink";
import { createJob, createMatch, listResumes } from "@/lib/endpoints";
import { errorMessage, focusFirstInvalid, serverFieldErrors } from "@/lib/forms";
import type { Resume } from "@/lib/types";
import { validateJob } from "@/lib/validation";

const FIELDS = ["title", "company", "location", "url", "text", "resumeId"] as const;
type Field = (typeof FIELDS)[number];

type ResumeList = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; resumes: Resume[] };

const EMPTY: Record<Field, string> = { title: "", company: "", location: "", url: "", text: "", resumeId: "" };

function fetchResumeList(set: (list: ResumeList) => void) {
  listResumes().then(
    (resumes) => set({ status: "ready", resumes }),
    (error) => set({ status: "error", message: errorMessage(error) }),
  );
}

/** The default resume, or the first one, until the user picks another. */
function preferredResumeId(list: ResumeList): string {
  if (list.status !== "ready") return "";
  const preferred = list.resumes.find((resume) => resume.is_default) ?? list.resumes[0];
  return preferred ? String(preferred.id) : "";
}

export default function NewMatchPage() {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [resumes, setResumes] = useState<ResumeList>({ status: "loading" });
  const [entered, setEntered] = useState(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const values = { ...entered, resumeId: entered.resumeId || preferredResumeId(resumes) };

  useEffect(() => {
    fetchResumeList(setResumes);
  }, []);

  function retryResumes() {
    setResumes({ status: "loading" });
    fetchResumeList(setResumes);
  }

  function onChange(event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) {
    const name = event.target.name as Field;
    setEntered((current) => ({ ...current, [name]: event.target.value }));
    setErrors((current) => ({ ...current, [name]: undefined }));
  }

  function showFieldErrors(found: Partial<Record<Field, string>>) {
    setErrors(found);
    focusFirstInvalid(formRef.current, FIELDS, found);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const found = validateJob(values);
    if (Object.keys(found).length) {
      showFieldErrors(found);
      return;
    }
    setErrors({});
    setSubmitting(true);
    try {
      const job = await createJob({
        title: values.title.trim(),
        company: values.company.trim(),
        location: values.location.trim() || undefined,
        url: values.url.trim() || undefined,
        text: values.text,
      });
      const match = await createMatch(Number(values.resumeId), job.id);
      // Stays "submitting" while the result page loads, so the form cannot be sent twice.
      router.push(`/match/${match.id}`);
    } catch (error) {
      const fieldErrors = serverFieldErrors(error);
      if (Object.keys(fieldErrors).length) showFieldErrors(fieldErrors);
      else setFormError(errorMessage(error));
      setSubmitting(false);
    }
  }

  const hasResumes = resumes.status === "ready" && resumes.resumes.length > 0;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-title font-bold tracking-tight">New match</h1>
        <p className="text-muted">Paste a job post and pick a resume. JobMatch scores how well they fit.</p>
      </header>
      <form
        ref={formRef}
        noValidate
        onSubmit={onSubmit}
        className="flex max-w-2xl flex-col gap-4 rounded-card border border-border bg-surface p-6"
      >
        <TextField label="Job title" name="title" maxLength={200} value={values.title} onChange={onChange} error={errors.title} />
        <TextField label="Company" name="company" maxLength={200} value={values.company} onChange={onChange} error={errors.company} />
        <TextField
          label="Location (optional)"
          name="location"
          maxLength={200}
          value={values.location}
          onChange={onChange}
          error={errors.location}
        />
        <TextField
          label="Link to the job post (optional)"
          name="url"
          type="url"
          inputMode="url"
          maxLength={500}
          value={values.url}
          onChange={onChange}
          error={errors.url}
        />
        <TextField
          multiline
          rows={12}
          label="Job description"
          name="text"
          hint="Up to 20,000 characters"
          value={values.text}
          onChange={onChange}
          error={errors.text}
        />
        {resumes.status === "loading" && (
          <p role="status" className="text-sm text-muted">
            Loading resumes…
          </p>
        )}
        {resumes.status === "error" && (
          <div className="flex flex-col items-start gap-3">
            <Alert tone="error">{resumes.message}</Alert>
            <Button type="button" variant="secondary" onClick={retryResumes}>
              Try again
            </Button>
          </div>
        )}
        {resumes.status === "ready" && !hasResumes && (
          <p className="text-sm text-muted">
            Upload a resume first. <TextLink href="/resumes">Go to My Resumes</TextLink>
          </p>
        )}
        {hasResumes && (
          <SelectField
            label="Resume"
            name="resumeId"
            value={values.resumeId}
            onChange={onChange}
            error={errors.resumeId}
            options={resumes.resumes.map((resume) => ({
              value: String(resume.id),
              label: resume.is_default ? `${resume.label} (default)` : resume.label,
            }))}
          />
        )}
        {formError && <Alert tone="error">{formError}</Alert>}
        <Button type="submit" loading={submitting} disabled={!hasResumes} className="self-start">
          Analyse
        </Button>
      </form>
    </div>
  );
}
