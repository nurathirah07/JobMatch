import { fireEvent, render, screen, within } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { createApplication, getMatch } from "@/lib/endpoints";
import type { Match } from "@/lib/types";

import { MatchResult } from "./MatchResult";
import { MissingSkillsDiff } from "./MissingSkillsDiff";
import { ScoreBreakdown } from "./ScoreBreakdown";
import { ScoreLine } from "./ScoreLine";
import { SkillsRoute } from "./SkillsRoute";

let mockId = "5";

jest.mock("next/navigation", () => ({
  useParams: () => ({ id: mockId }),
}));
jest.mock("@/lib/endpoints", () => ({
  getMatch: jest.fn(),
  createApplication: jest.fn(),
}));

const mockGetMatch = getMatch as jest.MockedFunction<typeof getMatch>;
const mockCreateApplication = createApplication as jest.MockedFunction<typeof createApplication>;

const MATCH: Match = {
  id: 5,
  total_score: 72,
  keyword_score: 2 / 3,
  similarity_score: 0.31,
  section_score: 0.75,
  matched: ["Python", "React"],
  missing: ["Kubernetes"],
  sections_found: ["skills", "education", "experience"],
  resume: { id: 4, label: "Siti CV 2026" },
  job: { id: 9, title: "Junior Backend Developer", company: "Kedai Data", location: "Kuala Lumpur", url: null },
  warning: null,
  application_id: null,
  created_at: "2026-12-23T08:00:00Z",
};

beforeEach(() => {
  mockId = "5";
  mockGetMatch.mockReset();
  mockCreateApplication.mockReset();
});

test("ScoreLine labels the score and puts the marker at the score", () => {
  render(<ScoreLine score={72} />);

  expect(screen.getByRole("region", { name: "Match score: 72 out of 100" })).toBeVisible();
  expect(screen.getByText("You are here").closest("[style]")).toHaveStyle({ left: "72%" });
});

test("ScoreBreakdown shows each part with its weight and the total", () => {
  render(<ScoreBreakdown match={MATCH} />);

  const table = screen.getByRole("table", { name: "How the score is made" });
  expect(within(table).getByText("2 of 3 found (67%)")).toBeVisible();
  expect(within(table).getByText("31%")).toBeVisible();
  expect(within(table).getByText("3 of 4 found (75%)")).toBeVisible();
  const total = within(table).getByRole("row", { name: /Total/ });
  expect(total).toHaveTextContent("72 out of 100");
});

test("ScoreBreakdown moves the skills weight when the job names no known skill", () => {
  render(<ScoreBreakdown match={{ ...MATCH, keyword_score: null, matched: [], missing: [] }} />);

  const table = screen.getByRole("table", { name: "How the score is made" });
  expect(within(table).getByText("No known skills in this job")).toBeVisible();
  expect(within(table).getByText("0%")).toBeVisible();
  expect(within(table).getByText("75%")).toBeVisible();
  expect(within(table).getByText("25%")).toBeVisible();
});

test("MissingSkillsDiff shows one + line per missing skill and the honesty note", () => {
  render(<MissingSkillsDiff missing={["Kubernetes"]} />);

  const lines = screen.getAllByRole("listitem");
  expect(lines).toHaveLength(1);
  expect(lines[0]).toHaveTextContent("Kubernetes");
  expect(within(lines[0]).getByText("+")).toBeInTheDocument();
  expect(screen.getByText("Keep a green line only if you have used that skill.")).toBeVisible();
});

test("MissingSkillsDiff renders nothing when no skill is missing", () => {
  const { container } = render(<MissingSkillsDiff missing={[]} />);

  expect(container).toBeEmptyDOMElement();
});

test("SkillsRoute counts the skills found and marks the missing ones", () => {
  render(<SkillsRoute matched={MATCH.matched} missing={MATCH.missing} />);

  expect(screen.getByText("2 of 3 are on your resume")).toBeVisible();
  expect(screen.getByText("Kubernetes, not on your resume")).toBeVisible();
  expect(screen.getByText("Python")).toBeVisible();
});

test("SkillsRoute says so when the job names no known skill", () => {
  render(<SkillsRoute matched={[]} missing={[]} />);

  expect(screen.getByText("This job names no skills JobMatch knows.")).toBeVisible();
});

test("MatchResult loads the match and shows the job and the warning", async () => {
  mockGetMatch.mockResolvedValue({ ...MATCH, warning: "This job description names no skills JobMatch knows." });
  render(<MatchResult />);

  expect(await screen.findByRole("heading", { level: 1, name: "Junior Backend Developer" })).toBeVisible();
  expect(mockGetMatch).toHaveBeenCalledWith(5);
  expect(screen.getByText("Kedai Data, Kuala Lumpur")).toBeVisible();
  expect(screen.getByRole("status")).toHaveTextContent("This job description names no skills JobMatch knows.");
  expect(screen.getByRole("link", { name: "Siti CV 2026" })).toHaveAttribute("href", "/resumes/4");
});

test("MatchResult links to the job post in a new tab when it has a link", async () => {
  mockGetMatch.mockResolvedValue({ ...MATCH, job: { ...MATCH.job, location: null, url: "https://example.com/jobs/1" } });
  render(<MatchResult />);

  const link = await screen.findByRole("link", { name: "View job post (opens in a new tab)" });
  expect(link).toHaveAttribute("href", "https://example.com/jobs/1");
  expect(link).toHaveAttribute("target", "_blank");
  expect(link).toHaveAttribute("rel", "noopener noreferrer");
  expect(screen.getByText("Kedai Data")).toBeVisible();
});

test("MatchResult says every skill is there when none is missing", async () => {
  mockGetMatch.mockResolvedValue({ ...MATCH, keyword_score: 1, matched: ["Python", "React"], missing: [] });
  render(<MatchResult />);

  expect(await screen.findByText("Your resume has every skill this job names.")).toBeVisible();
  expect(screen.queryByText("Missing skills")).not.toBeInTheDocument();
});

test("MatchResult shows not found for another user's match", async () => {
  mockGetMatch.mockRejectedValue(new ApiError(404, "Match not found."));
  render(<MatchResult />);

  expect(await screen.findByRole("alert")).toHaveTextContent("Match not found.");
  expect(screen.getByRole("link", { name: "Start a new match" })).toHaveAttribute("href", "/match/new");
});

test("MatchResult does not call the API for a non-numeric id", async () => {
  mockId = "abc";
  render(<MatchResult />);

  expect(await screen.findByRole("alert")).toHaveTextContent("Match not found.");
  expect(mockGetMatch).not.toHaveBeenCalled();
});

test("ScoreBreakdown is a section named by its caption", () => {
  render(<ScoreBreakdown match={MATCH} />);

  expect(screen.getByRole("region", { name: "How the score is made" })).toBeVisible();
});

const SAVED = {
  id: 7,
  stage: "saved" as const,
  responded: false,
  date_applied: null,
  follow_up_date: null,
  contact_name: null,
  notes: null,
  updated_at: "2026-12-23T08:05:00Z",
  job: MATCH.job,
  resume: MATCH.resume,
  match: { id: 5, total_score: 72 },
};

test("Save as application saves once and links to the application", async () => {
  mockGetMatch.mockResolvedValue(MATCH);
  mockCreateApplication.mockResolvedValue(SAVED);
  render(<MatchResult />);
  const button = await screen.findByRole("button", { name: "Save as application" });
  fireEvent.click(button);
  expect(mockCreateApplication).toHaveBeenCalledTimes(1);
  expect(mockCreateApplication).toHaveBeenCalledWith(5);
  expect(await screen.findByText("Saved to your tracker.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "View application" })).toHaveAttribute("href", "/applications/7");
  expect(screen.queryByRole("button", { name: "Save as application" })).not.toBeInTheDocument();
});

test("a saved match shows View application instead of the button", async () => {
  mockGetMatch.mockResolvedValue({ ...MATCH, application_id: 7 });
  render(<MatchResult />);
  expect(await screen.findByRole("link", { name: "View application" })).toHaveAttribute("href", "/applications/7");
  expect(screen.queryByRole("button", { name: "Save as application" })).not.toBeInTheDocument();
});

test("a failed save shows the error and keeps the button", async () => {
  mockGetMatch.mockResolvedValue(MATCH);
  mockCreateApplication.mockRejectedValue(new ApiError(0, "Cannot reach the server. Check your connection and try again."));
  render(<MatchResult />);
  fireEvent.click(await screen.findByRole("button", { name: "Save as application" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Cannot reach the server. Check your connection and try again.");
  expect(screen.getByRole("button", { name: "Save as application" })).toBeEnabled();
});
