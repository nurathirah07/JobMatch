import { Button } from "@/components/ui/Button";
import type { Resume, SectionKey } from "@/lib/types";

const SECTION_ORDER: SectionKey[] = ["skills", "education", "experience", "projects"];
const SECTION_LABELS: Record<SectionKey, string> = {
  skills: "Skills",
  education: "Education",
  experience: "Experience",
  projects: "Projects",
};
const UPLOAD_DATE = new Intl.DateTimeFormat("en-MY", { dateStyle: "medium" });

export function ResumeCard({ resume, onDelete }: { resume: Resume; onDelete: (id: number) => void }) {
  const found = SECTION_ORDER.filter((key) => resume.sections[key]);
  const missing = SECTION_ORDER.filter((key) => !resume.sections[key]);

  function confirmDelete() {
    if (window.confirm(`Delete "${resume.label}"? This also deletes its match results.`)) onDelete(resume.id);
  }

  return (
    <li className="flex flex-col gap-4 border-b border-border py-5 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-xl font-medium break-words">{resume.label}</h3>
          {resume.is_default && (
            <span className="rounded-full border border-accent px-2.5 py-0.5 text-xs font-medium text-accent">Default</span>
          )}
        </div>
        <p className="text-sm break-all text-muted">
          {resume.file_name} · Uploaded {UPLOAD_DATE.format(new Date(resume.uploaded_at))}
        </p>
        {found.length > 0 && (
          <ul aria-label="Sections found" className="flex flex-wrap gap-2">
            {found.map((key) => (
              <li key={key} className="rounded-full border border-border px-2.5 py-0.5 text-xs">
                {SECTION_LABELS[key]}
              </li>
            ))}
          </ul>
        )}
        {missing.length > 0 && (
          <p className="text-sm text-muted">Not found: {missing.map((key) => SECTION_LABELS[key]).join(", ")}</p>
        )}
      </div>
      <Button variant="danger" onClick={confirmDelete} className="self-start">
        Delete<span className="sr-only"> {resume.label}</span>
      </Button>
    </li>
  );
}
