import { render, screen, within } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { getResume } from "@/lib/endpoints";
import type { AtsReport, ResumeDetail } from "@/lib/types";

import { ResumeView } from "./ResumeView";

let mockId = "7";

jest.mock("next/navigation", () => ({
  useParams: () => ({ id: mockId }),
}));
jest.mock("@/lib/endpoints", () => ({
  getResume: jest.fn(),
}));

const mockGetResume = getResume as jest.MockedFunction<typeof getResume>;

const RESUME: ResumeDetail = {
  id: 7,
  label: "Siti CV 2026",
  file_name: "siti.pdf",
  sections: { skills: "Python, React", education: "BSc Computer Science" },
  skills: ["Python", "React"],
  is_default: true,
  uploaded_at: "2026-12-22T08:00:00Z",
  raw_text: "Siti Aminah\nPython, React",
  ats: null,
};

beforeEach(() => {
  mockId = "7";
  mockGetResume.mockReset();
});

test("shows the sections, skills and full text", async () => {
  mockGetResume.mockResolvedValue(RESUME);
  render(<ResumeView />);

  expect(await screen.findByRole("heading", { level: 1, name: "Siti CV 2026" })).toBeVisible();
  expect(mockGetResume).toHaveBeenCalledWith(7);
  expect(screen.getByText("BSc Computer Science")).toBeVisible();
  expect(screen.getByText("Projects not found")).toBeVisible();
  expect(within(screen.getByRole("list", { name: "Skills found" })).getAllByRole("listitem")).toHaveLength(2);
  expect(screen.getByText(/Siti Aminah/).closest("details")).not.toBeNull();
});

test("shows not found for another user's resume", async () => {
  mockGetResume.mockRejectedValue(new ApiError(404, "Resume not found."));
  render(<ResumeView />);

  expect(await screen.findByRole("alert")).toHaveTextContent("Resume not found.");
  expect(screen.getByRole("link", { name: "Back to My Resumes" })).toHaveAttribute("href", "/resumes");
});

test("does not call the API for a non-numeric id", async () => {
  mockId = "abc";
  render(<ResumeView />);

  expect(await screen.findByRole("alert")).toHaveTextContent("Resume not found.");
  expect(mockGetResume).not.toHaveBeenCalled();
});

test("a missing section is a heading too, so heading navigation reaches it", async () => {
  mockGetResume.mockResolvedValue(RESUME);
  render(<ResumeView />);

  expect(await screen.findByRole("heading", { level: 3, name: "Projects not found" })).toBeVisible();
});

test("says what to change when the Skills section has no known skill", async () => {
  mockGetResume.mockResolvedValue({ ...RESUME, skills: [] });
  render(<ResumeView />);

  expect(
    await screen.findByText("No known skills found in your Skills section. Write each skill by its usual name, such as Python or React."),
  ).toBeVisible();
});

test("points to the missing Skills section when there is none", async () => {
  mockGetResume.mockResolvedValue({ ...RESUME, sections: { education: "BSc Computer Science" }, skills: [] });
  render(<ResumeView />);

  expect(await screen.findByText("No skills found yet, because this resume has no Skills section.")).toBeVisible();
});

test("the full text card has a heading like the other cards", async () => {
  mockGetResume.mockResolvedValue(RESUME);
  render(<ResumeView />);

  expect(await screen.findByRole("heading", { level: 2, name: "Full text JobMatch read" })).toBeInTheDocument();
});

const CLEAN: AtsReport = {
  file_type: "pdf",
  pages: 1,
  images: 0,
  tables: 0,
  missing_sections: [],
  has_cgpa: true,
  has_muet: true,
  has_spm_stpm: true,
  personal: [],
};

async function formatCheck(ats: AtsReport | null) {
  mockGetResume.mockResolvedValue({ ...RESUME, ats });
  render(<ResumeView />);
  const section = await screen.findByRole("region", { name: "Format check" });
  return within(section);
}

test("the format check of a clean PDF says each part is fine", async () => {
  const check = await formatCheck(CLEAN);

  expect(check.getByText("How an applicant tracking system is likely to read this file.")).toBeVisible();
  for (const text of ["1 page", "No images", "No tables", "All four sections found", "CGPA stated", "MUET stated", "SPM or STPM stated"]) {
    expect(check.getByText(text)).toBeVisible();
  }
  expect(check.queryByRole("heading", { name: "Personal details" })).toBeNull();
  expect(check.getAllByRole("listitem")).toHaveLength(7);
});

test("the format check names every warning", async () => {
  const check = await formatCheck({
    ...CLEAN,
    pages: 3,
    images: 2,
    tables: 1,
    missing_sections: ["experience", "projects"],
    has_cgpa: false,
    has_muet: false,
    has_spm_stpm: false,
    personal: ["ic_number", "age"],
  });

  expect(check.getByText("3 pages. Keep a graduate resume to 1 or 2 pages.")).toBeVisible();
  expect(check.getByText("2 images. ATS software skips images, so keep no important text inside one.")).toBeVisible();
  expect(check.getByText("1 table. Some ATS software reads tables out of order. Put key details in plain lines.")).toBeVisible();
  expect(check.getByText("Not found: Experience, Projects")).toBeVisible();
  expect(check.getByText("No CGPA found")).toBeVisible();
  expect(check.getByText("No MUET result found")).toBeVisible();
  expect(check.getByText("No SPM or STPM results found")).toBeVisible();
  expect(
    check.getByText("Remove your IC number and age. Employers do not need them, and PDPA 2010 favours leaving them out."),
  ).toBeVisible();
});

test("the format check singular and long lists read naturally", async () => {
  const check = await formatCheck({ ...CLEAN, pages: 2, images: 1, tables: 2, personal: ["ic_number", "race", "religion", "age"] });

  expect(check.getByText("2 pages")).toBeVisible();
  expect(check.getByText("1 image. ATS software skips images, so keep no important text inside one.")).toBeVisible();
  expect(check.getByText("2 tables. Some ATS software reads tables out of order. Put key details in plain lines.")).toBeVisible();
  expect(
    check.getByText(
      "Remove your IC number, race, religion and age. Employers do not need them, and PDPA 2010 favours leaving them out.",
    ),
  ).toBeVisible();
});

test("a Word file has no page count", async () => {
  const check = await formatCheck({ ...CLEAN, file_type: "docx", pages: null });

  expect(check.getByRole("heading", { level: 3, name: "Pages" })).toBeVisible();
  expect(check.getByText("n/a for Word files")).toBeVisible();
});

test("a resume built from text shows the file facts as not checked", async () => {
  const check = await formatCheck({ ...CLEAN, file_type: null, pages: null, images: null, tables: null });

  expect(check.getAllByText("Not checked")).toHaveLength(3);
  expect(check.getByText("All four sections found")).toBeVisible();
});

test("a resume from before the format check asks for a new upload", async () => {
  const check = await formatCheck(null);

  expect(check.getByText("Upload this resume again to run the format check.")).toBeVisible();
  expect(check.queryByRole("list")).toBeNull();
});

test("the format check sits after the skills and before the full text", async () => {
  mockGetResume.mockResolvedValue({ ...RESUME, ats: CLEAN });
  render(<ResumeView />);

  const headings = (await screen.findAllByRole("heading", { level: 2 })).map((heading) => heading.textContent);
  expect(headings).toEqual(["Sections", "Skills found", "Format check", "Full text JobMatch read"]);
});

test("a PDF whose tables were not scanned shows only Tables as not checked", async () => {
  const check = await formatCheck({ ...CLEAN, tables: null });

  expect(check.getAllByText("Not checked")).toHaveLength(1);
  expect(check.getByText("1 page")).toBeVisible();
  expect(check.getByText("No images")).toBeVisible();
});

test("a reply from an older server without a format check still shows the page", async () => {
  mockGetResume.mockResolvedValue({ ...RESUME, ats: undefined } as unknown as ResumeDetail);
  render(<ResumeView />);

  const check = within(await screen.findByRole("region", { name: "Format check" }));
  expect(check.getByText("Upload this resume again to run the format check.")).toBeVisible();
});
