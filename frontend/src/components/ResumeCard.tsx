"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/Button";
import { Stop } from "@/components/ui/Stop";
import { TextField } from "@/components/ui/TextField";
import { TextLink } from "@/components/ui/TextLink";
import { SECTION_LABELS, SECTION_ORDER, formatUploadDate } from "@/lib/format";
import { errorMessage, focusFirstInvalid, serverFieldErrors } from "@/lib/forms";
import type { Resume } from "@/lib/types";
import { validateResumeName } from "@/lib/validation";

type ResumeCardProps = {
  resume: Resume;
  onDelete: (id: number) => void;
  /** Saves the new name; a rejected promise shows its message under the field. */
  onRename: (id: number, label: string) => Promise<void>;
  onSetDefault: (id: number) => Promise<void>;
};

function RenameForm({ resume, onRename, onClose }: { resume: Resume; onRename: ResumeCardProps["onRename"]; onClose: () => void }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [name, setName] = useState(resume.label);
  const [error, setError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    formRef.current?.querySelector("input")?.focus();
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const label = name.trim();
    const invalid = validateResumeName(label);
    if (invalid) {
      setError(invalid);
      focusFirstInvalid(formRef.current, ["label"], { label: invalid });
      return;
    }
    if (label === resume.label) {
      onClose();
      return;
    }
    setSaving(true);
    try {
      await onRename(resume.id, label);
      onClose();
    } catch (caught) {
      const message = serverFieldErrors(caught).label ?? errorMessage(caught);
      setError(message);
      setSaving(false);
      focusFirstInvalid(formRef.current, ["label"], { label: message });
    }
  }

  return (
    <form ref={formRef} noValidate onSubmit={onSubmit} className="flex flex-col gap-3">
      <TextField
        label="Resume name"
        name="label"
        maxLength={100}
        value={name}
        onChange={(event) => {
          setName(event.target.value);
          setError(undefined);
        }}
        error={error}
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={saving}>
          Save name
        </Button>
        <Button variant="quiet" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

export function ResumeCard({ resume, onDelete, onRename, onSetDefault }: ResumeCardProps) {
  // The action group; its first button is Rename.
  const actionsRef = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState(false);
  // Set when the rename form closes, or when this card becomes the default (its Set as default
  // button disappears), so focus goes to the Rename button once the card shows it.
  const returnFocus = useRef(false);
  const [settingDefault, setSettingDefault] = useState(false);

  useEffect(() => {
    if (editing || !returnFocus.current) return;
    if (settingDefault && !resume.is_default) return;
    returnFocus.current = false;
    actionsRef.current?.querySelector("button")?.focus();
  }, [editing, settingDefault, resume.is_default]);

  function confirmDelete() {
    if (window.confirm(`Delete "${resume.label}"? This also deletes its match results.`)) onDelete(resume.id);
  }

  async function setDefault() {
    setSettingDefault(true);
    returnFocus.current = true;
    try {
      await onSetDefault(resume.id);
    } catch {
      returnFocus.current = false;
    } finally {
      setSettingDefault(false);
    }
  }

  return (
    <li className="flex flex-col gap-4 rounded-card border border-border bg-surface p-5 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 flex-col gap-2">
        {editing ? (
          <RenameForm
            resume={resume}
            onRename={onRename}
            onClose={() => {
              returnFocus.current = true;
              setEditing(false);
            }}
          />
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-semibold wrap-break-word">
              <TextLink href={`/resumes/${resume.id}`} className="inline-flex min-h-11 items-center">
                {resume.label}
              </TextLink>
            </h3>
            {resume.is_default && (
              <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-on-accent">Default</span>
            )}
          </div>
        )}
        <p className="text-sm break-all text-muted">
          {resume.file_name}, uploaded {formatUploadDate(resume.uploaded_at)}
        </p>
        <ul aria-label="Resume sections" className="mt-1 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          {SECTION_ORDER.map((key) => {
            const found = Boolean(resume.sections[key]);
            return (
              <li key={key} className={`flex items-center gap-2 ${found ? "text-text" : "text-muted"}`}>
                <Stop state={found ? "reached" : "missing"} />
                {found ? SECTION_LABELS[key] : `${SECTION_LABELS[key]} not found`}
              </li>
            );
          })}
        </ul>
      </div>
      {!editing && (
        <div ref={actionsRef} className="flex flex-wrap gap-2 self-start">
          <Button variant="secondary" onClick={() => setEditing(true)} disabled={settingDefault}>
            Rename<span className="sr-only"> {resume.label}</span>
          </Button>
          {!resume.is_default && (
            <Button variant="secondary" onClick={setDefault} loading={settingDefault}>
              Set<span className="sr-only"> {resume.label}</span> as default
            </Button>
          )}
          <Button variant="danger" onClick={confirmDelete} disabled={settingDefault}>
            Delete<span className="sr-only"> {resume.label}</span>
          </Button>
        </div>
      )}
    </li>
  );
}
