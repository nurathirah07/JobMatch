import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { createJob, createMatch, extractJob, listResumes } from "@/lib/endpoints";
import type { Job, JobExtract, Match, Resume } from "@/lib/types";

import NewMatchPage from "./page";

const mockPush = jest.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));
jest.mock("@/lib/endpoints", () => ({
  listResumes: jest.fn(),
  createJob: jest.fn(),
  createMatch: jest.fn(),
  extractJob: jest.fn(),
}));

const mockListResumes = listResumes as jest.MockedFunction<typeof listResumes>;
const mockCreateJob = createJob as jest.MockedFunction<typeof createJob>;
const mockCreateMatch = createMatch as jest.MockedFunction<typeof createMatch>;
const mockExtractJob = extractJob as jest.MockedFunction<typeof extractJob>;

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

const PASTE = "Paste the job post or its link";
const FILLED: JobExtract = {
  title: "Junior Backend Developer",
  company: "Kedai Data Sdn Bhd",
  location: "",
  url: "",
  description: "We use Python and FastAPI.",
  source: "ai",
};

test("Fill in the details sends the pasted post and fills the fields; Analyse sends them", async () => {
  mockExtractJob.mockResolvedValue(FILLED);
  mockCreateJob.mockResolvedValue({ id: 9 } as Job);
  mockCreateMatch.mockResolvedValue({ id: 5 } as Match);
  render(<NewMatchPage />);
  await screen.findByLabelText("Resume");
  fireEvent.change(screen.getByLabelText("Location (optional)"), { target: { value: "Penang" } });
  fireEvent.change(screen.getByLabelText(PASTE), { target: { value: "  Junior Backend Developer at Kedai Data...  " } });
  fireEvent.click(screen.getByRole("button", { name: "Fill in the details" }));

  expect(await screen.findByText("Filled in by Gemini. Check the details, then press Analyse.")).toBeInTheDocument();
  expect(mockExtractJob).toHaveBeenCalledWith({ text: "Junior Backend Developer at Kedai Data..." });
  expect(screen.getByLabelText("Job title")).toHaveValue("Junior Backend Developer");
  expect(screen.getByLabelText("Company")).toHaveValue("Kedai Data Sdn Bhd");
  // The post did not say where, so what the user typed stays.
  expect(screen.getByLabelText("Location (optional)")).toHaveValue("Penang");
  expect(screen.getByLabelText("Job description")).toHaveValue("We use Python and FastAPI.");

  fireEvent.click(screen.getByRole("button", { name: "Analyse" }));
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/match/5"));
  expect(mockCreateJob).toHaveBeenCalledWith({
    title: "Junior Backend Developer",
    company: "Kedai Data Sdn Bhd",
    location: "Penang",
    url: undefined,
    text: "We use Python and FastAPI.",
  });
});

test("a lone link is sent as a link, and fills the link field when the page gives none", async () => {
  mockExtractJob.mockResolvedValue({ ...FILLED, source: "page" });
  render(<NewMatchPage />);
  await screen.findByLabelText("Resume");
  fireEvent.change(screen.getByLabelText(PASTE), { target: { value: "https://careers.example.com/jobs/1" } });
  fireEvent.click(screen.getByRole("button", { name: "Fill in the details" }));

  expect(await screen.findByText("Filled in from the page. Check the details, then press Analyse.")).toBeInTheDocument();
  expect(mockExtractJob).toHaveBeenCalledWith({ url: "https://careers.example.com/jobs/1" });
  expect(screen.getByLabelText("Link to the job post (optional)")).toHaveValue("https://careers.example.com/jobs/1");
});

test("a failed fill shows why and keeps what was typed", async () => {
  mockExtractJob.mockRejectedValue(
    new ApiError(422, "Could not read that page. Some sites, such as LinkedIn and JobStreet, block this. Copy the job post and paste it instead."),
  );
  render(<NewMatchPage />);
  await screen.findByLabelText("Resume");
  fireEvent.change(screen.getByLabelText("Job title"), { target: { value: "My own title" } });
  fireEvent.change(screen.getByLabelText(PASTE), { target: { value: "https://www.linkedin.com/jobs/view/1" } });
  fireEvent.click(screen.getByRole("button", { name: "Fill in the details" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Could not read that page.");
  expect(screen.getByLabelText("Job title")).toHaveValue("My own title");
});

test("an empty paste box asks for the post and sends nothing", async () => {
  render(<NewMatchPage />);
  await screen.findByLabelText("Resume");
  fireEvent.click(screen.getByRole("button", { name: "Fill in the details" }));

  expect(await screen.findByText("Paste the job post or its link.")).toBeVisible();
  expect(screen.getByLabelText(PASTE)).toHaveFocus();
  expect(mockExtractJob).not.toHaveBeenCalled();
});

test("a paste the server refuses shows its reason on the paste box", async () => {  // Final review, Important 4
  mockExtractJob.mockRejectedValue(new ApiError(422, "Check the highlighted fields.", { text: "Paste at most 50,000 characters." }));
  render(<NewMatchPage />);
  await screen.findByLabelText("Resume");
  fireEvent.change(screen.getByLabelText(PASTE), { target: { value: "a whole job page" } });
  fireEvent.click(screen.getByRole("button", { name: "Fill in the details" }));

  expect(await screen.findByText("Paste at most 50,000 characters.")).toBeVisible();
  expect(screen.getByLabelText(PASTE)).toHaveFocus();
  expect(screen.queryByText("Check the highlighted fields.")).not.toBeInTheDocument();
});
