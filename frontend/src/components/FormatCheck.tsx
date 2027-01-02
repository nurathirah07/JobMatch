import { Stop } from "@/components/ui/Stop";
import { SECTION_LABELS, SECTION_ORDER } from "@/lib/format";
import type { AtsReport, PersonalDetail } from "@/lib/types";

/** fine: nothing to change. warning: worth changing. note: worth knowing, not a fault. */
type Tone = "fine" | "warning" | "note";
type Row = { title: string; text: string; tone: Tone };

const NOT_CHECKED: Omit<Row, "title"> = { text: "Not checked", tone: "note" };

const PERSONAL_LABELS: Record<PersonalDetail, string> = {
  ic_number: "IC number",
  race: "race",
  religion: "religion",
  age: "age",
};

function count(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

/** "a", "a and b", "a, b and c". */
function joinWords(words: string[]) {
  return words.length <= 1 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

function fileRows(ats: AtsReport): Row[] {
  if (ats.file_type === null) {
    return ["Pages", "Images", "Tables"].map((title) => ({ title, ...NOT_CHECKED }));
  }
  let pages: Row;
  if (ats.pages === null) {
    pages = { title: "Pages", text: "n/a for Word files", tone: "note" };
  } else if (ats.pages > 2) {
    pages = { title: "Pages", text: `${ats.pages} pages. Keep a graduate resume to 1 or 2 pages.`, tone: "warning" };
  } else {
    pages = { title: "Pages", text: count(ats.pages, "page", "pages"), tone: "fine" };
  }
  const images: Row =
    ats.images === null
      ? { title: "Images", ...NOT_CHECKED }
      : ats.images === 0
      ? { title: "Images", text: "No images", tone: "fine" }
      : {
          title: "Images",
          text: `${count(ats.images, "image", "images")}. ATS software skips images, so keep no important text inside one.`,
          tone: "warning",
        };
  const tables: Row =
    ats.tables === null
      ? { title: "Tables", ...NOT_CHECKED }
      : ats.tables === 0
      ? { title: "Tables", text: "No tables", tone: "fine" }
      : {
          title: "Tables",
          text: `${count(ats.tables, "table", "tables")}. Some ATS software reads tables out of order. Put key details in plain lines.`,
          tone: "warning",
        };
  return [pages, images, tables];
}

function rows(ats: AtsReport): Row[] {
  const missing = SECTION_ORDER.filter((key) => ats.missing_sections.includes(key)).map((key) => SECTION_LABELS[key]);
  const result: Row[] = [
    ...fileRows(ats),
    missing.length === 0
      ? { title: "Sections", text: "All four sections found", tone: "fine" }
      : { title: "Sections", text: `Not found: ${missing.join(", ")}`, tone: "warning" },
    ats.has_cgpa ? { title: "CGPA", text: "CGPA stated", tone: "fine" } : { title: "CGPA", text: "No CGPA found", tone: "note" },
    ats.has_muet ? { title: "MUET", text: "MUET stated", tone: "fine" } : { title: "MUET", text: "No MUET result found", tone: "note" },
    ats.has_spm_stpm
      ? { title: "SPM or STPM", text: "SPM or STPM stated", tone: "fine" }
      : { title: "SPM or STPM", text: "No SPM or STPM results found", tone: "note" },
  ];
  if (ats.personal.length > 0) {
    const found = joinWords(ats.personal.map((kind) => PERSONAL_LABELS[kind]));
    result.push({
      title: "Personal details",
      text: `Remove your ${found}. Employers do not need them, and PDPA 2010 favours leaving them out.`,
      tone: "warning",
    });
  }
  return result;
}

/** How an applicant tracking system is likely to read the file (FR-13). */
export function FormatCheck({ ats }: { ats: AtsReport | null | undefined }) {
  return (
    <section aria-labelledby="format-heading" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
      <h2 id="format-heading" className="text-xl font-semibold">
        Format check
      </h2>
      <p className="text-sm text-muted">How an applicant tracking system is likely to read this file.</p>
      {/* undefined: a reply from a backend not yet updated, during a deploy */}
      {ats == null ? (
        <p className="text-muted">Upload this resume again to run the format check.</p>
      ) : (
        <ul aria-label="Format check" className="flex flex-col gap-5">
          {rows(ats).map((row) => (
            <li key={row.title} className="flex gap-3">
              <span className="flex h-7 flex-none items-center">
                <Stop state={row.tone === "fine" ? "reached" : "missing"} />
              </span>
              <div className="flex min-w-0 flex-col gap-1">
                <h3 className={`text-lg font-semibold ${row.tone === "note" ? "text-muted" : ""}`}>{row.title}</h3>
                <p className={`text-sm ${row.tone === "note" ? "text-muted" : ""}`}>{row.text}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
