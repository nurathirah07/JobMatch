import { STAGES } from "./stages";
import type { Application, Stage } from "./types";

const newestFirst = (a: Application, b: Application) => b.updated_at.localeCompare(a.updated_at) || b.id - a.id;

/** Cards per column, in board order, newest first inside a column (M3 plan T3). */
export function groupByStage(apps: Application[]): Record<Stage, Application[]> {
  const columns = Object.fromEntries(STAGES.map((stage) => [stage, [] as Application[]])) as Record<Stage, Application[]>;
  for (const app of apps) columns[app.stage].push(app);
  for (const stage of STAGES) columns[stage].sort(newestFirst);
  return columns;
}

/** A new list with one card moved to `stage`; the other cards are the same objects. */
export function moveTo(apps: Application[], id: number, stage: Stage, now: string): Application[] {
  return apps.map((app) => (app.id === id ? { ...app, stage, updated_at: now } : app));
}

/** The stage of the column a card was dropped on, or null when it was dropped elsewhere. */
export function stageFromDrop(overId: string | number | undefined): Stage | null {
  return typeof overId === "string" && (STAGES as string[]).includes(overId) ? (overId as Stage) : null;
}
