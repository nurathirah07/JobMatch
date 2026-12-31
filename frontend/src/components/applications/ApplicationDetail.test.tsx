import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { deleteApplication, getApplication, updateApplication } from "@/lib/endpoints";
import { application } from "@/lib/fixtures";
import { todayInMalaysia } from "@/lib/format";

import { ApplicationDetail } from "./ApplicationDetail";

let mockId = "3";
const mockPush = jest.fn();

jest.mock("next/navigation", () => ({
  useParams: () => ({ id: mockId }),
  useRouter: () => ({ push: mockPush }),
}));
jest.mock("@/lib/endpoints", () => ({
  getApplication: jest.fn(),
  updateApplication: jest.fn(),
  deleteApplication: jest.fn(),
}));

const mockGet = getApplication as jest.MockedFunction<typeof getApplication>;
const mockUpdate = updateApplication as jest.MockedFunction<typeof updateApplication>;
const mockDelete = deleteApplication as jest.MockedFunction<typeof deleteApplication>;

const APP = application(3, "applied", "2027-01-11T02:00:00Z", {
  date_applied: "2027-01-08",
  contact_name: "Puan Faridah",
  notes: "Asked about Docker",
  job: { id: 9, title: "Junior Backend Developer", company: "Kedai Data", location: "Kuala Lumpur", url: "https://example.com/jobs/9" },
  resume: { id: 4, label: "Siti CV 2026" },
  match: { id: 5, total_score: 72 },
});

const notes = () => screen.getByLabelText("Notes (optional)");

beforeEach(() => {
  jest.clearAllMocks();
  mockId = "3";
  mockGet.mockResolvedValue(APP);
});

test("shows the job, its links and the saved values", async () => {
  render(<ApplicationDetail />);
  expect(await screen.findByRole("heading", { level: 1, name: "Junior Backend Developer" })).toBeInTheDocument();
  expect(screen.getByText("Kedai Data, Kuala Lumpur")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /View job post/ })).toHaveAttribute("href", "https://example.com/jobs/9");
  expect(screen.getByRole("link", { name: "Match score 72" })).toHaveAttribute("href", "/match/5");
  expect(screen.getByRole("link", { name: "Siti CV 2026" })).toHaveAttribute("href", "/resumes/4");
  expect(screen.getByText("Last updated 11 Jan 2027")).toBeInTheDocument();
  expect(screen.getByLabelText("Stage")).toHaveValue("applied");
  expect(screen.getByLabelText("Date applied (optional)")).toHaveValue("2027-01-08");
  expect(screen.getByLabelText("Contact person (optional)")).toHaveValue("Puan Faridah");
  expect(notes()).toHaveValue("Asked about Docker");
});

test("Save changes sends only the changed fields", async () => {
  mockUpdate.mockResolvedValue({ ...APP, notes: "Asked about Docker and AWS" });
  render(<ApplicationDetail />);
  fireEvent.change(await screen.findByLabelText("Notes (optional)"), { target: { value: "Asked about Docker and AWS" } });
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  expect(await screen.findByText("Saved.")).toBeInTheDocument();
  expect(mockUpdate).toHaveBeenCalledWith(3, { notes: "Asked about Docker and AWS" });
});

test("an emptied field is sent as null", async () => {
  mockUpdate.mockResolvedValue({ ...APP, contact_name: null, date_applied: null });
  render(<ApplicationDetail />);
  fireEvent.change(await screen.findByLabelText("Contact person (optional)"), { target: { value: "   " } });
  fireEvent.change(screen.getByLabelText("Date applied (optional)"), { target: { value: "" } });
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith(3, { date_applied: null, contact_name: null }));
});

test("a server field error shows under its field", async () => {
  mockUpdate.mockRejectedValue(
    new ApiError(422, "Check the highlighted fields.", { date_applied: "The date applied cannot be in the future." }),
  );
  render(<ApplicationDetail />);
  fireEvent.change(await screen.findByLabelText("Date applied (optional)"), { target: { value: "2027-01-09" } });
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  expect(await screen.findByText("The date applied cannot be in the future.")).toBeInTheDocument();
  expect(screen.getByLabelText("Date applied (optional)")).toHaveAttribute("aria-invalid", "true");
  expect(screen.getByLabelText("Date applied (optional)")).toHaveFocus();
});

test("too-long notes are caught before sending", async () => {
  render(<ApplicationDetail />);
  fireEvent.change(await screen.findByLabelText("Notes (optional)"), { target: { value: "x".repeat(5001) } });
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  expect(await screen.findByText("Use at most 5000 characters.")).toBeInTheDocument();
  expect(mockUpdate).not.toHaveBeenCalled();
});

test("Delete asks first, then returns to the tracker", async () => {
  const confirm = jest.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
  mockDelete.mockResolvedValue(undefined);
  render(<ApplicationDetail />);
  const button = await screen.findByRole("button", { name: "Delete application" });
  fireEvent.click(button);
  expect(confirm).toHaveBeenCalledWith('Delete the application for "Junior Backend Developer"? The job and its match stay.');
  expect(mockDelete).not.toHaveBeenCalled();
  fireEvent.click(button);
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/tracker"));
  expect(mockDelete).toHaveBeenCalledWith(3);
  confirm.mockRestore();
});

test("a missing application shows Application not found.", async () => {
  mockGet.mockRejectedValue(new ApiError(404, "Application not found."));
  render(<ApplicationDetail />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Application not found.");
  expect(screen.getByRole("link", { name: "Back to the tracker" })).toHaveAttribute("href", "/tracker");
});

test("a bad id never calls the API", async () => {
  mockId = "abc";
  render(<ApplicationDetail />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Application not found.");
  expect(mockGet).not.toHaveBeenCalled();
});

// --- M4 Task 10: follow-up date
const followUp = () => screen.getByLabelText("Follow-up date");

test("the follow-up date field allows today or later and says where it shows", async () => {
  render(<ApplicationDetail />);
  expect(await screen.findByLabelText("Follow-up date")).toHaveAttribute("min", todayInMalaysia());
  expect(screen.getByText("The dashboard lists it when it is 3 days away or less.")).toBeInTheDocument();
});

test("a new follow-up date is sent", async () => {
  mockUpdate.mockResolvedValue({ ...APP, follow_up_date: "2099-01-20" });
  render(<ApplicationDetail />);
  fireEvent.change(await screen.findByLabelText("Follow-up date"), { target: { value: "2099-01-20" } });
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith(3, { follow_up_date: "2099-01-20" }));
  expect(await screen.findByText("Saved.")).toBeInTheDocument();
});

test("clearing the follow-up date sends null", async () => {
  mockGet.mockResolvedValue({ ...APP, follow_up_date: "2099-01-20" });
  mockUpdate.mockResolvedValue({ ...APP, follow_up_date: null });
  render(<ApplicationDetail />);
  expect(await screen.findByLabelText("Follow-up date")).toHaveValue("2099-01-20");
  fireEvent.change(followUp(), { target: { value: "" } });
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith(3, { follow_up_date: null }));
});

test("an unchanged follow-up date is not sent", async () => {
  mockGet.mockResolvedValue({ ...APP, follow_up_date: "2099-01-20" });
  mockUpdate.mockResolvedValue({ ...APP, follow_up_date: "2099-01-20", notes: "Call back" });
  render(<ApplicationDetail />);
  fireEvent.change(await screen.findByLabelText("Notes (optional)"), { target: { value: "Call back" } });
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith(3, { notes: "Call back" }));
});

test("the server's past-date message shows under the follow-up field", async () => {
  mockUpdate.mockRejectedValue(new ApiError(422, "Check the highlighted fields.", { follow_up_date: "The follow-up date cannot be in the past." }));
  render(<ApplicationDetail />);
  fireEvent.change(await screen.findByLabelText("Follow-up date"), { target: { value: "2027-01-01" } });
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  expect(await screen.findByText("The follow-up date cannot be in the past.")).toBeInTheDocument();
  expect(followUp()).toHaveAttribute("aria-invalid", "true");
  expect(followUp()).toHaveFocus();
});
