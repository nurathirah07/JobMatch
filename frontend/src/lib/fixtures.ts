import type { Application, Stage } from "./types";

/** Test data: an application with a plausible job, resume and score. */
export function application(id: number, stage: Stage, updatedAt: string, overrides: Partial<Application> = {}): Application {
  return {
    id,
    stage,
    responded: false,
    date_applied: null,
    follow_up_date: null,
    contact_name: null,
    notes: null,
    updated_at: updatedAt,
    job: { id: 100 + id, title: `Job ${id}`, company: "Acme", location: null, url: null },
    resume: { id: 4, label: "Siti CV 2026" },
    match: { id: 200 + id, total_score: 70 },
    ...overrides,
  };
}
