import type { Application, Stage } from "./types";

/** Board columns, left to right. */
export const STAGES: Stage[] = ["saved", "applied", "interview", "offer", "rejected"];

export const STAGE_LABELS: Record<Stage, string> = {
  saved: "Saved",
  applied: "Applied",
  interview: "Interview",
  offer: "Offer",
  rejected: "Rejected",
};

/** The stops of a card's stage line. Rejected is not a stop: it ends the line wherever the job got to. */
export const LINE_STAGES: Exclude<Stage, "rejected">[] = ["saved", "applied", "interview", "offer"];

type StageFields = Pick<Application, "stage" | "responded" | "date_applied">;

/** How far the job got (M3 plan T5). A rejected card shows the furthest stage it reached. */
export function furthestStage(app: StageFields): Exclude<Stage, "rejected"> {
  if (app.stage !== "rejected") return app.stage;
  if (app.responded) return "interview";
  if (app.date_applied) return "applied";
  return "saved";
}

const REJECTED_TEXT: Record<Exclude<Stage, "rejected" | "offer">, string> = {
  interview: "Rejected after interview",
  applied: "Rejected after applying",
  saved: "Rejected before applying",
};

export function stageText(app: StageFields): string {
  if (app.stage !== "rejected") return STAGE_LABELS[app.stage];
  const reached = furthestStage(app);
  return REJECTED_TEXT[reached === "offer" ? "interview" : reached];
}
