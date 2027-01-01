"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

import { FormatCheck } from "@/components/FormatCheck";
import { Alert } from "@/components/ui/Alert";
import { Stop } from "@/components/ui/Stop";
import { TextLink } from "@/components/ui/TextLink";
import { getResume } from "@/lib/endpoints";
import { SECTION_LABELS, SECTION_ORDER, formatUploadDate } from "@/lib/format";
import { errorMessage } from "@/lib/forms";
import { parseId } from "@/lib/params";
import type { ResumeDetail } from "@/lib/types";

const NOT_FOUND = "Resume not found.";

type Loaded = { id: number; resume: ResumeDetail } | { id: number; error: string };

function BackLink() {
  return (
    <TextLink href="/resumes" className="inline-flex min-h-11 items-center self-start text-sm">
      Back to My Resumes
    </TextLink>
  );
}

export function ResumeView() {
  const id = parseId(useParams<{ id: string }>().id);
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    if (id === null) return;
    let cancelled = false;
    getResume(id).then(
      (resume) => {
        if (!cancelled) setLoaded({ id, resume });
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
  if (!loaded || loaded.id !== id || !("resume" in loaded)) {
    return (
      <p role="status" className="text-muted">
        Loading resume…
      </p>
    );
  }

  const { resume } = loaded;
  const skillCount = resume.skills.length;

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <BackLink />
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-title font-bold tracking-tight wrap-break-word">{resume.label}</h1>
          {resume.is_default && (
            <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-on-accent">Default</span>
          )}
        </div>
        <p className="text-sm break-all text-muted">
          {resume.file_name}, uploaded {formatUploadDate(resume.uploaded_at)}
        </p>
      </header>

      <section aria-labelledby="sections-heading" className="flex flex-col gap-5 rounded-card border border-border bg-surface p-6">
        <h2 id="sections-heading" className="text-xl font-semibold">
          Sections
        </h2>
        <ul aria-label="Resume sections" className="flex flex-col gap-5">
          {SECTION_ORDER.map((key) => {
            const text = resume.sections[key]?.trim();
            const label = SECTION_LABELS[key];
            return (
              <li key={key} className="flex gap-3">
                <span className="flex h-7 flex-none items-center">
                  <Stop state={text ? "reached" : "missing"} />
                </span>
                {text ? (
                  <div className="flex min-w-0 flex-col gap-1">
                    <h3 className="text-lg font-semibold">{label}</h3>
                    <p className="text-sm whitespace-pre-wrap wrap-break-word">{text}</p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-1">
                    <h3 className="text-lg font-semibold text-muted">{label} not found</h3>
                    <p className="text-sm text-muted">Use a heading such as &ldquo;{label}&rdquo; so an ATS can find this section.</p>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="skills-heading" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="skills-heading" className="text-xl font-semibold">
            Skills found
          </h2>
          <p className="text-sm text-muted tabular-nums">
            {skillCount} {skillCount === 1 ? "skill" : "skills"}
          </p>
        </div>
        {skillCount > 0 ? (
          <ul aria-label="Skills found" className="flex flex-wrap gap-2">
            {resume.skills.map((skill) => (
              <li key={skill} className="rounded-full border border-border px-3 py-1 text-sm">
                {skill}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted">
            {resume.sections.skills?.trim()
              ? "No known skills found in your Skills section. Write each skill by its usual name, such as Python or React."
              : "No skills found yet, because this resume has no Skills section."}
          </p>
        )}
      </section>

      <FormatCheck ats={resume.ats} />

      <details className="rounded-card border border-border bg-surface">
        <summary className="min-h-11 cursor-pointer rounded-card px-6 py-4 text-xl font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text">
          <h2 className="inline">Full text JobMatch read</h2>
        </summary>
        <div className="flex flex-col gap-3 border-t border-border px-6 py-5">
          <p className="text-sm text-muted">
            This is the text an ATS reads from your file. If something is missing here, an ATS cannot see it either.
          </p>
          <p className="text-sm whitespace-pre-wrap wrap-break-word">{resume.raw_text}</p>
        </div>
      </details>
    </div>
  );
}
