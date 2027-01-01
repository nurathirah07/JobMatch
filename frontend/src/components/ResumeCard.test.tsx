import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import ResumesPage from "@/app/(app)/resumes/page";
import { ApiError } from "@/lib/api";
import { listResumes, updateResume } from "@/lib/endpoints";
import type { Resume } from "@/lib/types";

import { ResumeCard } from "./ResumeCard";

jest.mock("@/lib/endpoints", () => ({
  listResumes: jest.fn(),
  updateResume: jest.fn(),
  deleteResume: jest.fn(),
  uploadResume: jest.fn(),
}));

const mockList = listResumes as jest.MockedFunction<typeof listResumes>;
const mockUpdate = updateResume as jest.MockedFunction<typeof updateResume>;

const RESUME: Resume = {
  id: 7,
  label: "Siti CV 2026",
  file_name: "siti.pdf",
  sections: { skills: "Python" },
  skills: ["Python"],
  is_default: false,
  uploaded_at: "2026-12-22T08:00:00Z",
};
const DEFAULT: Resume = { ...RESUME, id: 8, label: "Siti CV short", file_name: "short.pdf", is_default: true };

const card = (label: string) => screen.getByRole("link", { name: label }).closest("li") as HTMLElement;

function renderCard(resume: Resume = RESUME) {
  render(
    <ul>
      <ResumeCard resume={resume} onDelete={jest.fn()} onRename={jest.fn()} onSetDefault={jest.fn()} />
    </ul>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
});

test("links the label to the resume page", () => {
  renderCard();
  expect(screen.getByRole("link", { name: "Siti CV 2026" })).toHaveAttribute("href", "/resumes/7");
});

test("the default card has no Set as default button", () => {
  renderCard(DEFAULT);
  expect(screen.getByText("Default")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /as default/ })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Rename Siti CV short" })).toBeInTheDocument();
});

test("an empty name is caught before sending, and Cancel puts focus back on Rename", () => {
  const onRename = jest.fn();
  render(
    <ul>
      <ResumeCard resume={RESUME} onDelete={jest.fn()} onRename={onRename} onSetDefault={jest.fn()} />
    </ul>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Rename Siti CV 2026" }));
  const field = screen.getByLabelText("Resume name");
  expect(field).toHaveValue("Siti CV 2026");
  expect(field).toHaveFocus();
  fireEvent.change(field, { target: { value: "   " } });
  fireEvent.click(screen.getByRole("button", { name: "Save name" }));
  expect(screen.getByText("Enter a name for this resume.")).toBeInTheDocument();
  expect(onRename).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.queryByLabelText("Resume name")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Rename Siti CV 2026" })).toHaveFocus();
});

test("renaming sends the label and shows the new name", async () => {
  mockList.mockResolvedValueOnce([DEFAULT, RESUME]).mockResolvedValueOnce([DEFAULT, { ...RESUME, label: "Siti CV final" }]);
  mockUpdate.mockResolvedValue({ ...RESUME, label: "Siti CV final" });
  render(<ResumesPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Rename Siti CV 2026" }));
  fireEvent.change(screen.getByLabelText("Resume name"), { target: { value: "  Siti CV final " } });
  fireEvent.click(screen.getByRole("button", { name: "Save name" }));

  expect(await screen.findByRole("link", { name: "Siti CV final" })).toBeInTheDocument();
  expect(mockUpdate).toHaveBeenCalledWith(7, { label: "Siti CV final" });
  expect(screen.queryByLabelText("Resume name")).not.toBeInTheDocument();
});

test("a name the server refuses shows under the field", async () => {
  mockList.mockResolvedValue([RESUME]);
  mockUpdate.mockRejectedValue(new ApiError(422, "Check the highlighted fields.", { label: "Use at most 100 characters." }));
  render(<ResumesPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Rename Siti CV 2026" }));
  fireEvent.change(screen.getByLabelText("Resume name"), { target: { value: "Another name" } });
  fireEvent.click(screen.getByRole("button", { name: "Save name" }));
  expect(await screen.findByText("Use at most 100 characters.")).toBeInTheDocument();
  expect(screen.getByLabelText("Resume name")).toHaveAttribute("aria-invalid", "true");
});

test("Set as default moves the Default badge", async () => {
  mockList
    .mockResolvedValueOnce([DEFAULT, RESUME])
    .mockResolvedValueOnce([{ ...DEFAULT, is_default: false }, { ...RESUME, is_default: true }]);
  mockUpdate.mockResolvedValue({ ...RESUME, is_default: true });
  render(<ResumesPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Set Siti CV 2026 as default" }));

  await waitFor(() => expect(within(card("Siti CV 2026")).getByText("Default")).toBeInTheDocument());
  expect(mockUpdate).toHaveBeenCalledWith(7, { is_default: true });
  expect(within(card("Siti CV short")).queryByText("Default")).not.toBeInTheDocument();
  expect(screen.getAllByText("Default")).toHaveLength(1);
});

test("a failed Set as default shows the error above the list", async () => {
  mockList.mockResolvedValue([DEFAULT, RESUME]);
  mockUpdate.mockRejectedValue(new ApiError(404, "Resume not found."));
  render(<ResumesPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Set Siti CV 2026 as default" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Resume not found.");
});

test("the new name shows before the list reloads, and the change is announced", async () => {
  mockList.mockResolvedValueOnce([DEFAULT, RESUME]).mockReturnValueOnce(new Promise(() => {}));
  mockUpdate.mockResolvedValue({ ...RESUME, label: "Siti CV final" });
  render(<ResumesPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Rename Siti CV 2026" }));
  fireEvent.change(screen.getByLabelText("Resume name"), { target: { value: "Siti CV final" } });
  fireEvent.click(screen.getByRole("button", { name: "Save name" }));

  expect(await screen.findByRole("link", { name: "Siti CV final" })).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Siti CV 2026" })).not.toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent('Renamed to "Siti CV final".');
});

test("Set as default is announced and puts focus on the card's Rename button", async () => {
  mockList.mockResolvedValueOnce([DEFAULT, RESUME]).mockReturnValueOnce(new Promise(() => {}));
  mockUpdate.mockResolvedValue({ ...RESUME, is_default: true });
  render(<ResumesPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Set Siti CV 2026 as default" }));

  expect(await screen.findByRole("status")).toHaveTextContent('"Siti CV 2026" is now your default resume.');
  expect(within(card("Siti CV 2026")).getByText("Default")).toBeInTheDocument();
  expect(within(card("Siti CV short")).queryByText("Default")).not.toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole("button", { name: "Rename Siti CV 2026" })).toHaveFocus());
});

test("Rename and Delete wait while Set as default is saving", async () => {
  mockList.mockResolvedValue([DEFAULT, RESUME]);
  mockUpdate.mockReturnValue(new Promise(() => {}));
  render(<ResumesPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Set Siti CV 2026 as default" }));

  const item = card("Siti CV 2026");
  await waitFor(() => expect(within(item).getByRole("button", { name: "Rename Siti CV 2026" })).toBeDisabled());
  expect(within(item).getByRole("button", { name: /Delete/ })).toBeDisabled();
});
