import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { createJob, createMatch, listResumes } from "@/lib/endpoints";
import type { Job, Match, Resume } from "@/lib/types";

import NewMatchPage from "./page";

const mockPush = jest.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));
jest.mock("@/lib/endpoints", () => ({
  listResumes: jest.fn(),
  createJob: jest.fn(),
  createMatch: jest.fn(),
}));

const mockListResumes = listResumes as jest.MockedFunction<typeof listResumes>;
const mockCreateJob = createJob as jest.MockedFunction<typeof createJob>;
const mockCreateMatch = createMatch as jest.MockedFunction<typeof createMatch>;

function resume(id: number, label: string, isDefault: boolean): Resume {
  return { id, label, file_name: `${label}.pdf`, sections: {}, skills: [], is_default: isDefault, uploaded_at: "2026-12-22T08:00:00Z" };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockListResumes.mockResolvedValue([resume(3, "Old CV", false), resume(4, "Siti CV 2026", true)]);
});

test("opens the result after creating the job and the match", async () => {
  mockCreateJob.mockResolvedValue({ id: 9 } as Job);
  mockCreateMatch.mockResolvedValue({ id: 5 } as Match);
  render(<NewMatchPage />);

  expect(await screen.findByLabelText("Resume")).toHaveValue("4");
  fireEvent.change(screen.getByLabelText("Job title"), { target: { value: "Junior Developer" } });
  fireEvent.change(screen.getByLabelText("Company"), { target: { value: "Acme" } });
  fireEvent.change(screen.getByLabelText("Job description"), { target: { value: "We need Python." } });
  fireEvent.click(screen.getByRole("button", { name: "Analyse" }));

  await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/match/5"));
  expect(mockCreateJob).toHaveBeenCalledWith({
    title: "Junior Developer",
    company: "Acme",
    location: undefined,
    url: undefined,
    text: "We need Python.",
  });
  expect(mockCreateMatch).toHaveBeenCalledWith(4, 9);
});

test("shows field errors without calling the API", async () => {
  render(<NewMatchPage />);
  await screen.findByLabelText("Resume");
  fireEvent.click(screen.getByRole("button", { name: "Analyse" }));

  expect(await screen.findByText("Enter the job title.")).toBeVisible();
  expect(screen.getByLabelText("Job title")).toHaveFocus();
  expect(mockCreateJob).not.toHaveBeenCalled();
});

test("asks for a resume when there are none", async () => {
  mockListResumes.mockResolvedValue([]);
  render(<NewMatchPage />);

  expect(await screen.findByText("Upload a resume first.")).toBeVisible();
  expect(screen.getByRole("link", { name: "Go to My Resumes" })).toHaveAttribute("href", "/resumes");
  expect(screen.getByRole("button", { name: "Analyse" })).toBeDisabled();
});

test("offers Try again when the resumes fail to load", async () => {
  mockListResumes.mockRejectedValueOnce(new Error("Network down"));
  render(<NewMatchPage />);

  expect(await screen.findByRole("alert")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));

  expect(await screen.findByLabelText("Resume")).toHaveValue("4");
  expect(mockListResumes).toHaveBeenCalledTimes(2);
});

test("states the job description limit before it is reached", async () => {
  render(<NewMatchPage />);

  expect(await screen.findByLabelText("Job description")).toHaveAccessibleDescription("Up to 20,000 characters");
});
