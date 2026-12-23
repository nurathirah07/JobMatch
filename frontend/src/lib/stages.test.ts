import { furthestStage, LINE_STAGES, STAGE_LABELS, STAGES, stageText } from "./stages";
import type { Application } from "./types";

type StageFields = Pick<Application, "stage" | "responded" | "date_applied">;

const card = (fields: Partial<StageFields>): StageFields => ({
  stage: "saved",
  responded: false,
  date_applied: null,
  ...fields,
});

test("the board has the five stages in order, and the line the first four", () => {
  expect(STAGES).toEqual(["saved", "applied", "interview", "offer", "rejected"]);
  expect(LINE_STAGES).toEqual(["saved", "applied", "interview", "offer"]);
  expect(STAGE_LABELS.interview).toBe("Interview");
});

test("furthestStage keeps the stage of a card that is not rejected", () => {
  expect(furthestStage(card({ stage: "interview", responded: true }))).toBe("interview");
  expect(furthestStage(card({ stage: "applied", date_applied: "2027-01-05" }))).toBe("applied");
});

test("a rejected card reached interview when it responded", () => {
  expect(furthestStage(card({ stage: "rejected", responded: true, date_applied: "2027-01-05" }))).toBe("interview");
});

test("a rejected card reached applied when it has a date", () => {
  expect(furthestStage(card({ stage: "rejected", date_applied: "2027-01-05" }))).toBe("applied");
});

test("a rejected card with neither stayed at saved", () => {
  expect(furthestStage(card({ stage: "rejected" }))).toBe("saved");
});

test("stageText", () => {
  expect(stageText(card({ stage: "applied", date_applied: "2027-01-05" }))).toBe("Applied");
  expect(stageText(card({ stage: "rejected", responded: true }))).toBe("Rejected after interview");
  expect(stageText(card({ stage: "rejected", date_applied: "2027-01-05" }))).toBe("Rejected after applying");
  expect(stageText(card({ stage: "rejected" }))).toBe("Rejected before applying");
});
