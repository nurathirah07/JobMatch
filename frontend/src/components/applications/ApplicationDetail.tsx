"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";

import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { SelectField } from "@/components/ui/SelectField";
import { TextField } from "@/components/ui/TextField";
import { TextLink } from "@/components/ui/TextLink";
import { deleteApplication, getApplication, updateApplication } from "@/lib/endpoints";
import { formatUploadDate, todayInMalaysia } from "@/lib/format";
import { errorMessage, focusFirstInvalid, serverFieldErrors } from "@/lib/forms";
import { parseId } from "@/lib/params";
import { STAGE_LABELS, STAGES } from "@/lib/stages";
import type { Application, ApplicationPatch, Stage } from "@/lib/types";
import { validateApplication } from "@/lib/validation";

const NOT_FOUND = "Application not found.";
const FIELDS = ["stage", "date_applied", "follow_up_date", "contact_name", "notes"] as const;
type Field = (typeof FIELDS)[number];
type Values = Record<Field, string>;

type Loaded = { id: number; app: Application } | { id: number; error: string };

function valuesOf(app: Application): Values {
  return {
    stage: app.stage,
    date_applied: app.date_applied ?? "",
    follow_up_date: app.follow_up_date ?? "",
    contact_name: app.contact_name ?? "",
    notes: app.notes ?? "",
  };
}

/** Only the fields that differ from the saved application; an emptied field is sent as null. */
function changes(app: Application, values: Values): ApplicationPatch {
  const patch: ApplicationPatch = {};
  if (values.stage !== app.stage) patch.stage = values.stage as Stage;
  const date = values.date_applied || null;
  if (date !== app.date_applied) patch.date_applied = date;
  const followUp = values.follow_up_date || null;
  if (followUp !== app.follow_up_date) patch.follow_up_date = followUp;
  const contact = values.contact_name.trim() || null;
  if (contact !== app.contact_name) patch.contact_name = contact;
  const notes = values.notes.trim() || null;
  if (notes !== app.notes) patch.notes = notes;
  return patch;
}

function BackLink() {
  return (
    <TextLink href="/tracker" className="inline-flex min-h-11 items-center self-start text-sm">
      Back to the tracker
    </TextLink>
  );
}

function EditForm({ app, onSaved }: { app: Application; onSaved: (app: Application) => void }) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState<Values>(() => valuesOf(app));
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  function onChange(event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) {
    const name = event.target.name as Field;
    setValues((current) => ({ ...current, [name]: event.target.value }));
    setErrors((current) => ({ ...current, [name]: undefined }));
    setNotice(null);
  }

  function showFieldErrors(found: Partial<Record<Field, string>>) {
    setErrors(found);
    focusFirstInvalid(formRef.current, FIELDS, found);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);
    const found = validateApplication(values);
    if (Object.keys(found).length) {
      showFieldErrors(found);
      return;
    }
    setErrors({});
    const patch = changes(app, values);
    if (Object.keys(patch).length === 0) {
      setNotice({ tone: "success", text: "Saved." });
      return;
    }
    setSaving(true);
    try {
      const saved = await updateApplication(app.id, patch);
      onSaved(saved);
      setValues(valuesOf(saved));
      setNotice({ tone: "success", text: "Saved." });
    } catch (error) {
      const fieldErrors = serverFieldErrors(error);
      if (Object.keys(fieldErrors).length) showFieldErrors(fieldErrors);
      else setNotice({ tone: "error", text: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  }

  async function onDelete() {
    if (!window.confirm(`Delete the application for "${app.job.title}"? The job and its match stay.`)) return;
    setNotice(null);
    setDeleting(true);
    try {
      await deleteApplication(app.id);
      // Stays "deleting" while the tracker loads, so it cannot be pressed twice.
      router.push("/tracker");
    } catch (error) {
      setNotice({ tone: "error", text: errorMessage(error) });
      setDeleting(false);
    }
  }

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <form
        ref={formRef}
        noValidate
        onSubmit={onSubmit}
        className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6"
      >
        <SelectField
          label="Stage"
          name="stage"
          value={values.stage}
          onChange={onChange}
          error={errors.stage}
          options={STAGES.map((stage) => ({ value: stage, label: STAGE_LABELS[stage] }))}
        />
        <TextField
          label="Date applied (optional)"
          name="date_applied"
          type="date"
          max={todayInMalaysia()}
          hint="Filled in when you move the card to Applied"
          value={values.date_applied}
          onChange={onChange}
          error={errors.date_applied}
        />
        <TextField
          label="Follow-up date"
          name="follow_up_date"
          type="date"
          min={todayInMalaysia()}
          hint="The dashboard lists it when it is 3 days away or less."
          value={values.follow_up_date}
          onChange={onChange}
          error={errors.follow_up_date}
        />
        <TextField
          label="Contact person (optional)"
          name="contact_name"
          maxLength={200}
          value={values.contact_name}
          onChange={onChange}
          error={errors.contact_name}
        />
        <TextField
          multiline
          rows={6}
          label="Notes (optional)"
          name="notes"
          hint="Up to 5,000 characters"
          value={values.notes}
          onChange={onChange}
          error={errors.notes}
        />
        {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
        <Button type="submit" loading={saving} disabled={deleting} className="self-start">
          Save changes
        </Button>
      </form>
      <Button variant="danger" onClick={onDelete} loading={deleting} disabled={saving} className="self-start">
        Delete application
      </Button>
    </div>
  );
}

export function ApplicationDetail() {
  const id = parseId(useParams<{ id: string }>().id);
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    if (id === null) return;
    let cancelled = false;
    getApplication(id).then(
      (app) => {
        if (!cancelled) setLoaded({ id, app });
      },
      (error) => {
        if (!cancelled) setLoaded({ id, error: errorMessage(error) });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [id]);

  const error = id === null ? NOT_FOUND : loaded?.id === id && "error" in loaded ? loaded.error : null;
  if (error) {
    return (
      <div className="flex flex-col items-start gap-4">
        <Alert tone="error">{error}</Alert>
        <BackLink />
      </div>
    );
  }
  if (!loaded || loaded.id !== id || !("app" in loaded)) {
    return (
      <p role="status" className="text-muted">
        Loading application…
      </p>
    );
  }

  const { app } = loaded;
  const { job, resume, match } = app;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-title font-bold tracking-tight wrap-break-word">{job.title}</h1>
        <p className="text-muted wrap-break-word">{job.location ? `${job.company}, ${job.location}` : job.company}</p>
        <div className="flex flex-wrap gap-x-6 text-sm">
          {job.url && (
            <TextLink href={job.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center">
              View job post<span className="sr-only"> (opens in a new tab)</span>
            </TextLink>
          )}
          {match && (
            <TextLink href={`/match/${match.id}`} className="inline-flex min-h-11 items-center">
              Match score {match.total_score}
            </TextLink>
          )}
          {resume && (
            <p className="inline-flex items-center gap-1">
              Resume:{" "}
              <TextLink href={`/resumes/${resume.id}`} className="inline-flex min-h-11 items-center">
                {resume.label}
              </TextLink>
            </p>
          )}
        </div>
        <p className="text-sm text-muted">Last updated {formatUploadDate(app.updated_at)}</p>
      </header>
      <EditForm key={app.id} app={app} onSaved={(saved) => setLoaded({ id: saved.id, app: saved })} />
    </div>
  );
}
