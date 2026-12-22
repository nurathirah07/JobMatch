import { Button } from "@/components/ui/Button";
import { Stop } from "@/components/ui/Stop";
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
  function confirmDelete() {
    if (window.confirm(`Delete "${resume.label}"? This also deletes its match results.`)) onDelete(resume.id);
  }

  return (
    <li className="flex flex-col gap-4 rounded-card border border-border bg-surface p-5 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-lg font-semibold wrap-break-word">{resume.label}</h3>
          {resume.is_default && (
            <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-on-accent">Default</span>
          )}
        </div>
        <p className="text-sm break-all text-muted">
          {resume.file_name}, uploaded {UPLOAD_DATE.format(new Date(resume.uploaded_at))}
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
      <Button variant="danger" onClick={confirmDelete} className="self-start">
        Delete<span className="sr-only"> {resume.label}</span>
      </Button>
    </li>
  );
}
