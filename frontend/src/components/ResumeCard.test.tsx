import { render, screen } from "@testing-library/react";

import type { Resume } from "@/lib/types";

import { ResumeCard } from "./ResumeCard";

const RESUME: Resume = {
  id: 7,
  label: "Siti CV 2026",
  file_name: "siti.pdf",
  sections: { skills: "Python" },
  skills: ["Python"],
  is_default: false,
  uploaded_at: "2026-12-22T08:00:00Z",
};

test("links the label to the resume page", () => {
  render(
    <ul>
      <ResumeCard resume={RESUME} onDelete={jest.fn()} />
    </ul>,
  );
  expect(screen.getByRole("link", { name: "Siti CV 2026" })).toHaveAttribute("href", "/resumes/7");
});
