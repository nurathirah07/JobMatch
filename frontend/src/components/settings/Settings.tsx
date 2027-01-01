"use client";

import { useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";

import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/TextField";
import { useAuth } from "@/lib/auth";
import { deleteMe, exportApplications, updateMe } from "@/lib/endpoints";
import { errorMessage, focusFirstInvalid, serverFieldErrors } from "@/lib/forms";
import type { User } from "@/lib/types";
import { splitSkills, validateProfile } from "@/lib/validation";

const FIELDS = ["name", "target_role", "key_skills"] as const;
type Field = (typeof FIELDS)[number];
type Values = Record<Field, string>;

const CARD = "flex flex-col gap-4 rounded-card border border-border bg-surface p-6";

const PRIVACY =
  "JobMatch sends two things to Google Gemini: job posts you paste to fill in a job, and the resume bullets you ask it to rewrite, with the skills you tick. It never sends your name, email or contact details. On Gemini's free tier, Google may use what it receives to improve its products.";

function valuesOf(user: User): Values {
  return { name: user.name, target_role: user.target_role ?? "", key_skills: user.key_skills.join(", ") };
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <h2 id={id} className="text-xl font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

function ProfileForm({ user, onSaved }: { user: User; onSaved: (user: User) => void }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState<Values>(() => valuesOf(user));
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  function onChange(event: ChangeEvent<HTMLInputElement>) {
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
    const found = validateProfile(values);
    if (Object.keys(found).length) {
      showFieldErrors(found);
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      const saved = await updateMe({
        name: values.name.trim(),
        target_role: values.target_role.trim() || null,
        key_skills: splitSkills(values.key_skills),
      });
      onSaved(saved);
      setValues(valuesOf(saved));
      setNotice({ tone: "success", text: "Profile saved." });
    } catch (error) {
      const fieldErrors = serverFieldErrors(error);
      if (Object.keys(fieldErrors).length) showFieldErrors(fieldErrors);
      else setNotice({ tone: "error", text: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form ref={formRef} noValidate onSubmit={onSubmit} className={CARD}>
      <TextField label="Name" name="name" autoComplete="name" maxLength={100} value={values.name} onChange={onChange} error={errors.name} />
      <TextField
        label="Target role"
        name="target_role"
        maxLength={100}
        value={values.target_role}
        onChange={onChange}
        error={errors.target_role}
      />
      <TextField
        label="Key skills"
        name="key_skills"
        hint="Separate skills with commas."
        value={values.key_skills}
        onChange={onChange}
        error={errors.key_skills}
      />
      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
      <Button type="submit" loading={saving} className="self-start">
        Save profile
      </Button>
    </form>
  );
}

function ExportApplications() {
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onDownload() {
    setError(null);
    setDownloading(true);
    try {
      const { blob, filename } = await exportApplications();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.append(link);
      link.click();
      link.remove();
      // Revoked on the next tick, so the browser has started the download first.
      setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className={CARD}>
      <p>Download every application as a CSV file you can open in Excel or Google Sheets.</p>
      {error && <Alert tone="error">{error}</Alert>}
      <Button variant="secondary" loading={downloading} onClick={onDownload} className="self-start">
        Download CSV
      </Button>
    </div>
  );
}

function DeleteAccount({ email, onDeleted }: { email: string; onDeleted: () => void }) {
  const [typed, setTyped] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const matches = typed.trim().toLowerCase() === email.toLowerCase();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!matches) return;
    setError(null);
    setDeleting(true);
    try {
      await deleteMe();
      // Logging out hides the page at once (the app layout shows its loading line), so nothing can be pressed twice.
      onDeleted();
    } catch (caught) {
      setError(errorMessage(caught));
      setDeleting(false);
    }
  }

  return (
    <form noValidate onSubmit={onSubmit} className={CARD}>
      <p>This deletes your account, resumes, jobs, matches and applications. It cannot be undone.</p>
      <TextField
        label="Type your email to confirm"
        name="confirm_email"
        type="email"
        autoComplete="off"
        value={typed}
        onChange={(event) => {
          setTyped(event.target.value);
          setError(null);
        }}
      />
      {error && <Alert tone="error">{error}</Alert>}
      <Button type="submit" variant="danger" loading={deleting} disabled={!matches} className="self-start">
        Delete my account
      </Button>
    </form>
  );
}

export function Settings() {
  const { user, updateUser, logout } = useAuth();
  // The app layout shows its own loading line until the login check passes.
  if (!user) return null;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-title font-bold tracking-tight">Settings</h1>
      </header>
      <div className="flex max-w-2xl flex-col gap-8">
        <Section id="profile" title="Profile">
          <ProfileForm key={user.id} user={user} onSaved={updateUser} />
        </Section>
        <Section id="export" title="Export">
          <ExportApplications />
        </Section>
        <Section id="privacy" title="Privacy">
          <div className={CARD}>
            <p>{PRIVACY}</p>
          </div>
        </Section>
        <Section id="delete-account" title="Delete account">
          <DeleteAccount email={user.email} onDeleted={() => logout("/")} />
        </Section>
      </div>
    </div>
  );
}
