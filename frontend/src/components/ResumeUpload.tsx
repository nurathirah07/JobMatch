"use client";

import { useId, useRef, useState, type FormEvent } from "react";

import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/TextField";
import { uploadResume } from "@/lib/endpoints";
import { errorMessage } from "@/lib/forms";
import type { Resume } from "@/lib/types";
import { validateResumeFile } from "@/lib/validation";

export function ResumeUpload({ onUploaded }: { onUploaded: (resume: Resume) => void }) {
  const fileId = useId();
  const fileErrorId = `${fileId}-error`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [label, setLabel] = useState("");
  const [fileError, setFileError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setServerError(null);
    setSuccess(null);
    const problem = file ? validateResumeFile(file) : "Choose a PDF or DOCX file to upload.";
    if (problem || !file) {
      setFileError(problem);
      inputRef.current?.focus();
      return;
    }
    setUploading(true);
    try {
      const resume = await uploadResume(file, label);
      onUploaded(resume);
      setSuccess(`Uploaded "${resume.label}".`);
      setFile(null);
      setLabel("");
      if (inputRef.current) inputRef.current.value = "";
    } catch (error) {
      setServerError(errorMessage(error));
    } finally {
      setUploading(false);
    }
  }

  return (
    <section aria-labelledby={`${fileId}-heading`} className="flex flex-col gap-4 rounded-card border border-border bg-surface p-5 sm:p-6">
      <h2 id={`${fileId}-heading`} className="text-xl font-semibold">
        Upload a resume
      </h2>
      {serverError && <Alert tone="error">{serverError}</Alert>}
      {success && <Alert tone="success">{success}</Alert>}
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <label htmlFor={fileId} className="text-sm font-semibold">
            Resume file (PDF or DOCX, up to 5 MB)
          </label>
          <input
            ref={inputRef}
            id={fileId}
            name="file"
            type="file"
            accept=".pdf,.docx"
            aria-invalid={fileError ? true : undefined}
            aria-describedby={fileError ? fileErrorId : undefined}
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setFileError(null);
            }}
            className="w-full rounded-control text-sm text-muted file:mr-3 file:min-h-11 file:cursor-pointer file:rounded-control file:border-2 file:border-text file:bg-surface file:px-4 file:text-sm file:font-semibold file:text-text hover:file:bg-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text"
          />
          {fileError && (
            <p id={fileErrorId} className="text-sm text-danger">
              {fileError}
            </p>
          )}
        </div>
        <TextField label="Name this version (optional)" name="label" maxLength={100} value={label} onChange={(event) => setLabel(event.target.value)} />
        <Button type="submit" loading={uploading} className="self-start">
          Upload
        </Button>
      </form>
    </section>
  );
}
