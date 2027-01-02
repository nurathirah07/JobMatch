import { fireEvent, render, screen, within } from "@testing-library/react";

import { AppShell } from "@/components/AppShell";
import { ApiError } from "@/lib/api";
import { getStats } from "@/lib/endpoints";
import { application } from "@/lib/fixtures";
import { formatDay } from "@/lib/format";
import type { Stats } from "@/lib/types";

import { Dashboard } from "./Dashboard";

jest.mock("@/lib/endpoints", () => ({ getStats: jest.fn() }));
jest.mock("next/navigation", () => ({ usePathname: () => "/dashboard" }));
jest.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { name: "Siti" }, logout: jest.fn() }) }));

const mockStats = getStats as jest.MockedFunction<typeof getStats>;

const job = (id: number, title: string, company: string) => ({ id: 100 + id, title, company, location: null, url: null });

const STATS: Stats = {
  total: 6,
  by_stage: { saved: 1, applied: 2, interview: 1, offer: 1, rejected: 1 },
  response_rate: 0.5,
  offer_rate: 0.25,
  interview_to_offer: 0.5,
  average_score: 64,
  follow_ups_due: [
    application(1, "applied", "2027-01-05T08:00:00Z", {
      follow_up_date: "2027-01-13",
      job: job(1, "Junior Backend Developer", "Kedai Data"),
    }),
  ],
  overdue: [
    application(2, "interview", "2027-01-02T08:00:00Z", {
      follow_up_date: "2027-01-09",
      job: job(2, "QA Engineer", "Ujian Pintar"),
    }),
  ],
  stale: [
    application(3, "applied", "2026-12-20T08:00:00Z", {
      date_applied: "2026-12-20",
      job: job(3, "Data Analyst", "Nombor Sdn Bhd"),
    }),
  ],
  by_resume: [
    { resume_id: 4, label: "Siti CV 2026", applications: 3, responses: 2 },
    { resume_id: 5, label: "Siti CV short", applications: 1, responses: 0 },
  ],
  weekly: [
    { week_start: "2026-11-23", count: 0 },
    { week_start: "2026-11-30", count: 1 },
    { week_start: "2026-12-07", count: 0 },
    { week_start: "2026-12-14", count: 2 },
    { week_start: "2026-12-21", count: 1 },
    { week_start: "2026-12-28", count: 0 },
    { week_start: "2027-01-04", count: 3 },
    { week_start: "2027-01-11", count: 1 },
  ],
};

const EMPTY_ATTENTION: Stats = { ...STATS, follow_ups_due: [], overdue: [], stale: [] };

const section = (name: string) => screen.getByRole("region", { name });

beforeEach(() => {
  jest.clearAllMocks();
});

test("shows the totals per stage", async () => {
  mockStats.mockResolvedValue(STATS);
  render(<Dashboard />);
  expect(screen.getByRole("heading", { level: 1, name: "Dashboard" })).toBeInTheDocument();
  const totals = await screen.findByRole("region", { name: "Applications by stage" });
  for (const [label, count] of [
    ["Saved", "1"],
    ["Applied", "2"],
    ["Interview", "1"],
    ["Offer", "1"],
    ["Rejected", "1"],
  ]) {
    expect(within(totals).getByText(label).closest("li")).toHaveTextContent(`${label}${count}`);
  }
});

test("shows the three rates and the average score as whole numbers", async () => {
  mockStats.mockResolvedValue(STATS);
  render(<Dashboard />);
  const rates = await screen.findByRole("region", { name: "Rates and average score" });
  for (const [label, value] of [
    ["Response rate", "50%"],
    ["Offer rate", "25%"],
    ["Interview to offer", "50%"],
    ["Average match score", "64"],
  ]) {
    expect(within(rates).getByText(label).closest("li")).toHaveTextContent(`${label}${value}`);
  }
});

test("a rate that cannot be counted yet shows a dash and a hint", async () => {
  mockStats.mockResolvedValue({ ...STATS, response_rate: null, offer_rate: null, interview_to_offer: null, average_score: null });
  render(<Dashboard />);
  const rates = await screen.findByRole("region", { name: "Rates and average score" });
  const response = within(rates).getByText("Response rate").closest("li") as HTMLElement;
  expect(response).toHaveTextContent("—");
  expect(within(response).getByText("Apply to a job to see this.")).toBeInTheDocument();
  expect(within(rates).getAllByText("Apply to a job to see this.")).toHaveLength(4);
});

test("lists what needs attention, each with a link, the company and the date", async () => {
  mockStats.mockResolvedValue(STATS);
  render(<Dashboard />);
  await screen.findByRole("region", { name: "Rates and average score" });
  const cases: [string, string, string, string][] = [
    ["Follow-ups due in the next 3 days", "Junior Backend Developer", "Kedai Data", "2027-01-13"],
    ["Overdue follow-ups", "QA Engineer", "Ujian Pintar", "2027-01-09"],
    ["No change for 14 days", "Data Analyst", "Nombor Sdn Bhd", "2026-12-20"],
  ];
  for (const [heading, title, company, date] of cases) {
    const list = section(heading);
    expect(within(list).getByRole("link", { name: title })).toHaveAttribute("href", expect.stringMatching(/^\/applications\/\d+$/));
    expect(within(list).getByText(company)).toBeInTheDocument();
    expect(within(list).getByText(formatDay(date), { exact: false })).toBeInTheDocument();
  }
  expect(screen.queryByText("Nothing needs your attention.")).not.toBeInTheDocument();
});

test("says so when nothing needs attention", async () => {
  mockStats.mockResolvedValue(EMPTY_ATTENTION);
  render(<Dashboard />);
  const attention = await screen.findByRole("region", { name: "Needs attention" });
  expect(within(attention).getByText("Nothing needs your attention.")).toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Overdue follow-ups" })).not.toBeInTheDocument();
});

test("shows results by resume version", async () => {
  mockStats.mockResolvedValue(STATS);
  render(<Dashboard />);
  const table = await screen.findByRole("table", { name: "Results by resume version" });
  const [head, first, second] = within(table).getAllByRole("row");
  expect(head).toHaveTextContent("ResumeApplicationsResponses");
  expect(first).toHaveTextContent("Siti CV 202632");
  expect(second).toHaveTextContent("Siti CV short10");
});

test("a new user sees how to start", async () => {
  mockStats.mockResolvedValue({
    ...EMPTY_ATTENTION,
    total: 0,
    by_stage: { saved: 0, applied: 0, interview: 0, offer: 0, rejected: 0 },
    response_rate: null,
    offer_rate: null,
    interview_to_offer: null,
    average_score: null,
    by_resume: [],
  });
  render(<Dashboard />);
  expect(await screen.findByText("No applications yet.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Start a new match" })).toHaveAttribute("href", "/match/new");
  expect(screen.queryByRole("region", { name: "Rates and average score" })).not.toBeInTheDocument();
});

test("a failed load shows the error and loads again on Try again", async () => {
  mockStats.mockRejectedValueOnce(new ApiError(500, "Something went wrong. Please try again.")).mockResolvedValueOnce(STATS);
  render(<Dashboard />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong. Please try again.");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByRole("region", { name: "Rates and average score" })).toBeInTheDocument();
  expect(mockStats).toHaveBeenCalledTimes(2);
});

test("the menu starts with Dashboard and ends with Settings, and the logo opens the dashboard", () => {
  render(
    <AppShell>
      <p>Page</p>
    </AppShell>,
  );
  const nav = screen.getByRole("navigation", { name: "Main" });
  expect(within(nav).getAllByRole("link").map((link) => link.textContent)).toEqual([
    "Dashboard",
    "My Resumes",
    "New match",
    "Tracker",
    "Settings",
  ]);
  expect(within(nav).getByRole("link", { name: "Dashboard" })).toHaveAttribute("href", "/dashboard");
  expect(within(nav).getByRole("link", { name: "Settings" })).toHaveAttribute("href", "/settings");
  expect(screen.getByRole("link", { name: /JobMatch/ })).toHaveAttribute("href", "/dashboard");
});

test("formatDay shows a calendar day without moving it across time zones", () => {
  expect(formatDay("2027-01-11")).toBe("11 Jan 2027");
});

test("the weekly chart lists each of the 8 weeks in a table", async () => {
  mockStats.mockResolvedValue(STATS);
  render(<Dashboard />);

  const weekly = within(await screen.findByRole("region", { name: "Applications sent per week" }));
  const table = weekly.getByRole("table", { name: "Applications sent per week" });
  expect(within(table).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["Week of", "Applications"]);
  const rows = within(table).getAllByRole("row").slice(1);
  expect(rows).toHaveLength(8);
  expect(rows.map((row) => within(row).getByRole("rowheader").textContent)).toEqual([
    "23 Nov",
    "30 Nov",
    "7 Dec",
    "14 Dec",
    "21 Dec",
    "28 Dec",
    "4 Jan",
    "11 Jan",
  ]);
  expect(rows.map((row) => within(row).getByRole("cell").textContent)).toEqual(["0", "1", "0", "2", "1", "0", "3", "1"]);
});

test("the weekly chart follows the rates", async () => {
  mockStats.mockResolvedValue(STATS);
  render(<Dashboard />);

  await screen.findByRole("region", { name: "Applications sent per week" });
  const headings = screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
  expect(headings.indexOf("Applications sent per week")).toBe(headings.indexOf("Rates and average score") + 1);
});

test("eight empty weeks show a sentence instead of a chart", async () => {
  mockStats.mockResolvedValue({ ...STATS, weekly: STATS.weekly.map((week) => ({ ...week, count: 0 })) });
  render(<Dashboard />);

  const weekly = within(await screen.findByRole("region", { name: "Applications sent per week" }));
  expect(weekly.getByText("No applications sent in the last 8 weeks.")).toBeInTheDocument();
  expect(weekly.queryByRole("table")).not.toBeInTheDocument();
});

test("stats from an older server without weekly counts still show the Dashboard", async () => {
  mockStats.mockResolvedValue({ ...STATS, weekly: undefined } as unknown as Stats);
  render(<Dashboard />);

  expect(await screen.findByRole("region", { name: "Rates and average score" })).toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Applications sent per week" })).not.toBeInTheDocument();
});
