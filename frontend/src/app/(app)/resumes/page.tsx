"use client";

import { useEffect, useState } from "react";

import { ResumeCard } from "@/components/ResumeCard";
import { ResumeUpload } from "@/components/ResumeUpload";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { deleteResume, listResumes } from "@/lib/endpoints";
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

  async function removeResume(id: number) {
    setActionError(null);
    try {
      await deleteResume(id);
      setState((current) =>
        current.status === "ready" ? { ...current, resumes: current.resumes.filter((resume) => resume.id !== id) } : current,
      );
    } catch (error) {
      setActionError(errorMessage(error));
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-[28px] font-bold tracking-[-0.03em]">My Resumes</h1>
      <ResumeUpload onUploaded={addResume} />
      <section aria-labelledby="your-resumes" className="flex flex-col gap-4">
        <h2 id="your-resumes" className="text-xl font-medium">
          Your resumes
        </h2>
        {actionError && <Alert tone="error">{actionError}</Alert>}
        {state.status === "loading" && (
          <p role="status" className="text-sm text-muted">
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
          <ul className="flex flex-col border-t border-border">
            {state.resumes.map((resume) => (
              <ResumeCard key={resume.id} resume={resume} onDelete={removeResume} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
