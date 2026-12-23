import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { application } from "@/lib/fixtures";
import { listApplications, updateApplication } from "@/lib/endpoints";

import { TrackerBoard } from "./TrackerBoard";

jest.mock("@/lib/endpoints", () => ({
  listApplications: jest.fn(),
  updateApplication: jest.fn(),
}));

const mockList = listApplications as jest.MockedFunction<typeof listApplications>;
const mockUpdate = updateApplication as jest.MockedFunction<typeof updateApplication>;

const APPS = [
  application(1, "saved", "2027-01-10T08:00:00Z", { job: { id: 101, title: "Junior Backend Developer", company: "Kedai Data", location: null, url: null } }),
  application(2, "saved", "2027-01-09T08:00:00Z"),
  application(3, "applied", "2027-01-08T08:00:00Z", { date_applied: "2027-01-08" }),
];

const column = (label: string) => screen.getByRole("region", { name: label });

beforeEach(() => {
  jest.clearAllMocks();
});

test("shows five columns with their counts", async () => {
  mockList.mockResolvedValue(APPS);
  render(<TrackerBoard />);
  expect(await screen.findByText("3 applications")).toBeInTheDocument();
  for (const [label, count] of [
    ["Saved", "2"],
    ["Applied", "1"],
    ["Interview", "0"],
    ["Offer", "0"],
    ["Rejected", "0"],
  ]) {
    // The count sits beside the heading, not in it, so heading navigation reads only the stage.
    expect(within(column(label)).getByRole("heading", { level: 2, name: label })).toBeInTheDocument();
    expect(within(column(label)).getByText(`${count} ${count === "1" ? "application" : "applications"}`)).toBeInTheDocument();
  }
  expect(within(column("Interview")).getByText("Nothing here yet")).toBeInTheDocument();
  expect(within(column("Saved")).getByRole("link", { name: "Junior Backend Developer" })).toHaveAttribute("href", "/applications/1");
});

test("Move to sends the new stage and keeps the card in the new column", async () => {
  mockList.mockResolvedValue(APPS);
  mockUpdate.mockResolvedValue({ ...APPS[0], stage: "applied", date_applied: "2027-01-11", updated_at: "2027-01-11T08:00:00Z" });
  render(<TrackerBoard />);
  const select = await screen.findByRole("combobox", { name: 'Move "Junior Backend Developer" to' });
  expect(select).toHaveValue("saved");
  fireEvent.change(select, { target: { value: "applied" } });
  fireEvent.click(screen.getByRole("button", { name: 'Move "Junior Backend Developer" to Applied' }));
  expect(within(column("Applied")).getByRole("link", { name: "Junior Backend Developer" })).toBeInTheDocument();
  expect(mockUpdate).toHaveBeenCalledWith(1, { stage: "applied" });
  await waitFor(() => expect(within(column("Applied")).getByText("2 applications")).toBeInTheDocument());
  expect(within(column("Saved")).queryByRole("link", { name: "Junior Backend Developer" })).not.toBeInTheDocument();
});

test("a failed move puts the card back and names the job", async () => {
  mockList.mockResolvedValue(APPS);
  mockUpdate.mockRejectedValue(new ApiError(0, "Cannot reach the server. Check your connection and try again."));
  render(<TrackerBoard />);
  fireEvent.change(await screen.findByRole("combobox", { name: 'Move "Junior Backend Developer" to' }), {
    target: { value: "offer" },
  });
  fireEvent.click(screen.getByRole("button", { name: 'Move "Junior Backend Developer" to Offer' }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    'Could not move "Junior Backend Developer". Cannot reach the server. Check your connection and try again.',
  );
  expect(within(column("Saved")).getByRole("link", { name: "Junior Backend Developer" })).toBeInTheDocument();
  expect(within(column("Offer")).queryByRole("link", { name: "Junior Backend Developer" })).not.toBeInTheDocument();
});

test("a card without a match says No score", async () => {
  mockList.mockResolvedValue([application(5, "saved", "2027-01-10T08:00:00Z", { match: null }), application(6, "saved", "2027-01-09T08:00:00Z")]);
  render(<TrackerBoard />);
  expect(await screen.findByText("No score")).toBeInTheDocument();
  expect(screen.getByText("Score 70")).toBeInTheDocument();
});

test("a rejected card shows how far it got", async () => {
  mockList.mockResolvedValue([application(7, "rejected", "2027-01-10T08:00:00Z", { responded: true, date_applied: "2027-01-02" })]);
  render(<TrackerBoard />);
  expect(await screen.findByText("1 application", { selector: "header p" })).toBeInTheDocument();
  expect(within(column("Rejected")).getByText("Rejected after interview")).toBeInTheDocument();
});

test("an empty board points to a new match", async () => {
  mockList.mockResolvedValue([]);
  render(<TrackerBoard />);
  expect(
    await screen.findByText("No applications yet. Run a match, then press Save as application to add the job here."),
  ).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Start a new match" })).toHaveAttribute("href", "/match/new");
  expect(screen.queryByRole("region", { name: "Saved" })).not.toBeInTheDocument();
});

test("a failed load offers Try again", async () => {
  mockList.mockRejectedValueOnce(new ApiError(0, "Cannot reach the server. Check your connection and try again.")).mockResolvedValueOnce(APPS);
  render(<TrackerBoard />);
  expect(screen.getByRole("status")).toHaveTextContent("Loading applications…");
  expect(await screen.findByRole("alert")).toHaveTextContent("Cannot reach the server.");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("3 applications")).toBeInTheDocument();
});

test("the Move to menu is labelled like every other field", async () => {
  mockList.mockResolvedValue(APPS);
  render(<TrackerBoard />);
  const select = (await screen.findByRole("combobox", { name: 'Move "Junior Backend Developer" to' })) as HTMLSelectElement;
  expect(select.labels[0]).toHaveClass("font-semibold", "text-text");
});

test("choosing a stage in Move to does not move the card until Move is pressed", async () => {
  // Arrow keys on a closed select fire change in Chrome on Windows, so a change alone must not move the card.
  mockList.mockResolvedValue(APPS);
  render(<TrackerBoard />);
  const select = await screen.findByRole("combobox", { name: 'Move "Junior Backend Developer" to' });
  expect(screen.queryByRole("button", { name: /^Move "Junior Backend Developer" to/ })).not.toBeInTheDocument();
  fireEvent.change(select, { target: { value: "interview" } });
  fireEvent.change(select, { target: { value: "rejected" } });
  expect(mockUpdate).not.toHaveBeenCalled();
  expect(within(column("Saved")).getByRole("link", { name: "Junior Backend Developer" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: 'Move "Junior Backend Developer" to Rejected' })).toBeInTheDocument();
});

test("a menu move keeps focus on the card's menu and says where the card went", async () => {
  mockList.mockResolvedValue(APPS);
  mockUpdate.mockResolvedValue({ ...APPS[0], stage: "applied", date_applied: "2027-01-11", updated_at: "2027-01-11T08:00:00Z" });
  render(<TrackerBoard />);
  fireEvent.change(await screen.findByRole("combobox", { name: 'Move "Junior Backend Developer" to' }), { target: { value: "applied" } });
  fireEvent.click(screen.getByRole("button", { name: 'Move "Junior Backend Developer" to Applied' }));
  await waitFor(() =>
    expect(within(column("Applied")).getByRole("combobox", { name: 'Move "Junior Backend Developer" to' })).toHaveFocus(),
  );
  expect(screen.getByText('Moved "Junior Backend Developer" to Applied.')).toBeInTheDocument();
});
