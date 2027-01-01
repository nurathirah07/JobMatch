import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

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

// --- M4 Task 11: filter bar
const filters = () => screen.getByRole("search", { name: "Filter applications" });

test("stage and dates reach the request at once", async () => {
  mockList.mockResolvedValue(APPS);
  render(<TrackerBoard />);
  await screen.findByText("3 applications");
  fireEvent.change(within(filters()).getByLabelText("Stage"), { target: { value: "applied" } });
  await waitFor(() => expect(mockList).toHaveBeenLastCalledWith({ stage: "applied" }));
  fireEvent.change(within(filters()).getByLabelText("Applied from"), { target: { value: "2027-01-01" } });
  fireEvent.change(within(filters()).getByLabelText("Applied to"), { target: { value: "2027-01-31" } });
  await waitFor(() =>
    expect(mockList).toHaveBeenLastCalledWith({ stage: "applied", from: "2027-01-01", to: "2027-01-31" }),
  );
});

test("Company waits 300 ms after typing stops", async () => {
  jest.useFakeTimers();
  try {
    mockList.mockResolvedValue(APPS);
    render(<TrackerBoard />);
    await screen.findByText("3 applications");
    const company = within(filters()).getByLabelText("Company");
    fireEvent.change(company, { target: { value: "Ked" } });
    act(() => jest.advanceTimersByTime(200));
    fireEvent.change(company, { target: { value: "Kedai" } });
    act(() => jest.advanceTimersByTime(299));
    expect(mockList).toHaveBeenCalledTimes(1);
    act(() => jest.advanceTimersByTime(1));
    expect(mockList).toHaveBeenCalledTimes(2);
    expect(mockList).toHaveBeenLastCalledWith({ company: "Kedai" });
  } finally {
    jest.useRealTimers();
  }
});

test("Clear filters shows only while a filter is set, and reloads everything", async () => {
  mockList.mockResolvedValue(APPS);
  render(<TrackerBoard />);
  await screen.findByText("3 applications");
  expect(screen.queryByRole("button", { name: "Clear filters" })).not.toBeInTheDocument();
  fireEvent.change(within(filters()).getByLabelText("Stage"), { target: { value: "saved" } });
  fireEvent.click(await screen.findByRole("button", { name: "Clear filters" }));

  await waitFor(() => expect(mockList).toHaveBeenLastCalledWith({}));
  expect(within(filters()).getByLabelText("Stage")).toHaveValue("");
  expect(screen.queryByRole("button", { name: "Clear filters" })).not.toBeInTheDocument();
});

test("no match says so and keeps the filter bar", async () => {
  mockList.mockResolvedValueOnce(APPS).mockResolvedValueOnce([]);
  render(<TrackerBoard />);
  await screen.findByText("3 applications");
  fireEvent.change(within(filters()).getByLabelText("Stage"), { target: { value: "offer" } });

  expect(await screen.findByText("No applications match these filters.", { selector: "p:not([role=status])" })).toBeInTheDocument();
  expect(filters()).toBeInTheDocument();
  expect(screen.queryByText(/No applications yet/)).not.toBeInTheDocument();
});

test("a from date after the to date shows under Applied from and the board keeps its cards", async () => {
  mockList
    .mockResolvedValueOnce(APPS)
    .mockResolvedValueOnce(APPS)
    .mockRejectedValueOnce(
      new ApiError(422, "Check the highlighted fields.", { from: "The start date must be on or before the end date." }),
    );
  render(<TrackerBoard />);
  await screen.findByText("3 applications");
  fireEvent.change(within(filters()).getByLabelText("Applied to"), { target: { value: "2027-01-01" } });
  await waitFor(() => expect(mockList).toHaveBeenCalledTimes(2));
  fireEvent.change(within(filters()).getByLabelText("Applied from"), { target: { value: "2027-02-01" } });

  expect(await screen.findByText("The start date must be on or before the end date.")).toBeInTheDocument();
  expect(within(filters()).getByLabelText("Applied from")).toHaveAttribute("aria-invalid", "true");
  expect(within(column("Saved")).getByRole("link", { name: "Junior Backend Developer" })).toBeInTheDocument();
});

test("moving a card still works with a filter set", async () => {
  mockList.mockResolvedValue(APPS);
  mockUpdate.mockResolvedValue({ ...APPS[0], stage: "applied" });
  render(<TrackerBoard />);
  await screen.findByText("3 applications");
  fireEvent.change(within(filters()).getByLabelText("Company"), { target: { value: "Kedai" } });
  await waitFor(() => expect(mockList).toHaveBeenLastCalledWith({ company: "Kedai" }), { timeout: 2000 });

  fireEvent.change(screen.getByRole("combobox", { name: 'Move "Junior Backend Developer" to' }), { target: { value: "applied" } });
  fireEvent.click(screen.getByRole("button", { name: 'Move "Junior Backend Developer" to Applied' }));
  await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith(1, { stage: "applied" }));
  expect(within(column("Applied")).getByRole("link", { name: "Junior Backend Developer" })).toBeInTheDocument();
});

test("Enter in Company applies it at once", async () => {
  jest.useFakeTimers();
  try {
    mockList.mockResolvedValue(APPS);
    render(<TrackerBoard />);
    await screen.findByText("3 applications");
    const company = within(filters()).getByLabelText("Company");
    fireEvent.change(company, { target: { value: "Kedai" } });
    fireEvent.keyDown(company, { key: "Enter" });
    expect(mockList).toHaveBeenLastCalledWith({ company: "Kedai" });
    act(() => jest.advanceTimersByTime(300));
    expect(mockList).toHaveBeenCalledTimes(2);
  } finally {
    jest.useRealTimers();
  }
});

test("Clear filters puts focus on Company", async () => {
  mockList.mockResolvedValue(APPS);
  render(<TrackerBoard />);
  await screen.findByText("3 applications");
  fireEvent.change(within(filters()).getByLabelText("Stage"), { target: { value: "saved" } });
  fireEvent.click(await screen.findByRole("button", { name: "Clear filters" }));
  expect(within(filters()).getByLabelText("Company")).toHaveFocus();
});

test("a filter result is counted as matches and announced", async () => {
  mockList.mockResolvedValueOnce(APPS).mockResolvedValueOnce([APPS[2]]).mockResolvedValueOnce(APPS);
  render(<TrackerBoard />);
  await screen.findByText("3 applications");
  fireEvent.change(within(filters()).getByLabelText("Stage"), { target: { value: "applied" } });

  // The board's own note; dnd-kit keeps a second status region for drags.
  const note = () => screen.getAllByRole("status").find((region) => region.classList.contains("sr-only"));
  expect(await screen.findByText("1 application matches these filters")).toBeInTheDocument();
  expect(note()).toHaveTextContent("1 application matches these filters.");
  fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
  expect(await screen.findByText("3 applications")).toBeInTheDocument();
  expect(note()).toHaveTextContent("Showing all 3 applications.");
});
