import { render, screen, within } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { getResume } from "@/lib/endpoints";
import type { ResumeDetail } from "@/lib/types";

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
