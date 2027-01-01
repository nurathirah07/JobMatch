"use client";

import { useEffect, useState } from "react";

import { ResumeCard } from "@/components/ResumeCard";
import { ResumeUpload } from "@/components/ResumeUpload";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { deleteResume, listResumes, updateResume } from "@/lib/endpoints";
import { errorMessage } from "@/lib/forms";
import type { Resume } from "@/lib/types";

type ListState = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; resumes: Resume[] };

function fetchResumes(setState: (state: ListState) => void) {
  listResumes().then(
    (resumes) => setState({ status: "ready", resumes }),
    (error) => setState({ status: "error", message: errorMessage(error) }),
  );
}

export default function ResumesPage() {
  const [state, setState] = useState<ListState>({ status: "loading" });
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionDone, setActionDone] = useState<string | null>(null);

  useEffect(() => {
    fetchResumes(setState);
  }, []);

  function retry() {
    setState({ status: "loading" });
    fetchResumes(setState);
  }

  function addResume(resume: Resume) {
    setState((current) => (current.status === "ready" ? { ...current, resumes: [resume, ...current.resumes] } : current));
  }

  /** Loads the list again, keeping the current one on screen, so exactly one card shows the Default badge. */
  function reload() {
    listResumes().then(
      (resumes) => setState({ status: "ready", resumes }),
      (error) => setActionError(errorMessage(error)),
    );
  }

  /** Shows the saved resume at once; the reload that follows brings any other change. */
  function showSaved(saved: Resume) {
    setState((current) =>
      current.status === "ready"
        ? {
            ...current,
            resumes: current.resumes.map((resume) =>
              resume.id === saved.id ? saved : saved.is_default ? { ...resume, is_default: false } : resume,
            ),
          }
        : current,
    );
  }

  async function renameResume(id: number, label: string) {
    setActionError(null);
    setActionDone(null);
    // A failure is shown under the card's name field, so it is not caught here.
    const saved = await updateResume(id, { label });
    showSaved(saved);
    setActionDone(`Renamed to "${saved.label}".`);
    reload();
  }

  async function setDefault(id: number) {
    setActionError(null);
    setActionDone(null);
    try {
      const saved = await updateResume(id, { is_default: true });
      showSaved(saved);
      setActionDone(`"${saved.label}" is now your default resume.`);
      reload();
    } catch (error) {
      setActionError(errorMessage(error));
      throw error;
    }
  }

  async function removeResume(id: number) {
    setActionError(null);
    setActionDone(null);
    try {
      await deleteResume(id);
      setState((current) =>
        current.status === "ready" ? { ...current, resumes: current.resumes.filter((resume) => resume.id !== id) } : current,
      );
      // Deleting the default makes the newest remaining resume the default on the server.
      reload();
    } catch (error) {
      setActionError(errorMessage(error));
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-title font-bold tracking-tight">My Resumes</h1>
      <ResumeUpload onUploaded={addResume} />
      <section aria-labelledby="your-resumes" className="flex flex-col gap-4">
        <h2 id="your-resumes" className="text-xl font-semibold">
          Your resumes
        </h2>
        {actionError && <Alert tone="error">{actionError}</Alert>}
        {actionDone && <Alert tone="success">{actionDone}</Alert>}
        {state.status === "loading" && (
          <p role="status" className="text-muted">
            Loading resumes…
          </p>
        )}
        {state.status === "error" && (
          <div className="flex flex-col items-start gap-3">
            <Alert tone="error">{state.message}</Alert>
            <Button variant="secondary" onClick={retry}>
              Try again
            </Button>
          </div>
        )}
        {state.status === "ready" && state.resumes.length === 0 && (
          <p className="text-muted">No resumes yet. Upload a PDF or DOCX to get started.</p>
        )}
        {state.status === "ready" && state.resumes.length > 0 && (
          <ul className="flex flex-col gap-3">
            {state.resumes.map((resume) => (
              <ResumeCard key={resume.id} resume={resume} onDelete={removeResume} onRename={renameResume} onSetDefault={setDefault} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
