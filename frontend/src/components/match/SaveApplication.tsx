"use client";

import { useState } from "react";

import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { TextLink } from "@/components/ui/TextLink";
import { createApplication } from "@/lib/endpoints";
import { errorMessage } from "@/lib/forms";

const LINK_ROW = "inline-flex min-h-11 items-center";

function ViewApplicationLink({ id }: { id: number }) {
  return (
    <TextLink href={`/applications/${id}`} className={`${LINK_ROW} self-start text-sm`}>
      View application
    </TextLink>
  );
}

/** Saves the match's job to the tracker; a job saved before links to its application instead. */
export function SaveApplication({ matchId, applicationId }: { matchId: number; applicationId: number | null }) {
  const [savedId, setSavedId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setError(null);
    setSaving(true);
    try {
      const application = await createApplication(matchId);
      setSavedId(application.id);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  if (savedId !== null) {
    return (
      <div className="flex flex-col items-start gap-2">
        <Alert tone="success">Saved to your tracker.</Alert>
        <ViewApplicationLink id={savedId} />
      </div>
    );
  }
  if (applicationId !== null) return <ViewApplicationLink id={applicationId} />;

  return (
    <div className="flex flex-col items-start gap-3">
      {error && <Alert tone="error">{error}</Alert>}
      <Button onClick={save} loading={saving}>
        Save as application
      </Button>
    </div>
  );
}
