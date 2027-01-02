"use client";

import { useEffect, useState, type ReactNode } from "react";

import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { TextLink } from "@/components/ui/TextLink";
import { WeeklyChart } from "@/components/dashboard/WeeklyChart";
import { getStats } from "@/lib/endpoints";
import { formatDay, formatUploadDate } from "@/lib/format";
import { errorMessage } from "@/lib/forms";
import { percent } from "@/lib/score";
import { STAGE_LABELS, STAGES } from "@/lib/stages";
import type { Application, Stats } from "@/lib/types";

type DashboardState = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; stats: Stats };

const TILE = "flex flex-col gap-1 rounded-card border border-border bg-surface p-6";
const TILE_LABEL = "text-sm text-muted";
const FIGURE = "text-title font-bold tabular-nums";
const NOT_YET = "Apply to a job to see this.";

const CELL = "py-3 pr-4 align-top last:pr-0";
const NUMBER_CELL = `${CELL} text-right tabular-nums`;

function fetchStats(setState: (state: DashboardState) => void) {
  getStats().then(
    (stats) => setState({ status: "ready", stats }),
    (error) => setState({ status: "error", message: errorMessage(error) }),
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <h2 id={id} className="text-xl font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Tile({ label, figure, hint }: { label: string; figure: string; hint?: string }) {
  return (
    <li className={TILE}>
      <p className={TILE_LABEL}>{label}</p>
      <p className={FIGURE}>{figure}</p>
      {hint && <p className={TILE_LABEL}>{hint}</p>}
    </li>
  );
}

function RateTile({ label, rate }: { label: string; rate: number | null }) {
  return rate === null ? <Tile label={label} figure="—" hint={NOT_YET} /> : <Tile label={label} figure={`${percent(rate)}%`} />;
}

function AttentionList({ id, title, apps, when }: { id: string; title: string; apps: Application[]; when: (app: Application) => string }) {
  if (apps.length === 0) return null;
  return (
    <Section id={id} title={title}>
      <ul className="flex flex-col gap-3">
        {apps.map((app) => (
          <li key={app.id} className="flex flex-col gap-1 rounded-card border border-border bg-surface p-4">
            <h3 className="text-lg font-semibold wrap-break-word">
              <TextLink href={`/applications/${app.id}`} className="inline-flex min-h-11 items-center">
                {app.job.title}
              </TextLink>
            </h3>
            <p className="text-sm text-muted wrap-break-word">{app.job.company}</p>
            {when(app) && <p className="text-sm tabular-nums">{when(app)}</p>}
          </li>
        ))}
      </ul>
    </Section>
  );
}

function ResumeTable({ rows }: { rows: Stats["by_resume"] }) {
  return (
    <section aria-labelledby="by-resume-caption" className="rounded-card border border-border bg-surface p-6">
      <table className="w-full border-collapse text-sm">
        <caption id="by-resume-caption" className="pb-3 text-left text-xl font-semibold">
          Results by resume version
        </caption>
        <thead>
          <tr className="border-b border-border text-left text-muted">
            <th scope="col" className={`${CELL} font-semibold`}>
              Resume
            </th>
            <th scope="col" className={`${NUMBER_CELL} font-semibold`}>
              Applications
            </th>
            <th scope="col" className={`${NUMBER_CELL} font-semibold`}>
              Responses
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.resume_id} className="border-b border-border">
              <th scope="row" className={`${CELL} text-left font-normal wrap-break-word`}>
                {row.label}
              </th>
              <td className={NUMBER_CELL}>{row.applications}</td>
              <td className={NUMBER_CELL}>{row.responses}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Overview({ stats }: { stats: Stats }) {
  const nothingDue = stats.follow_ups_due.length + stats.overdue.length + stats.stale.length === 0;

  return (
    <>
      <Section id="by-stage" title="Applications by stage">
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {STAGES.map((stage) => (
            <Tile key={stage} label={STAGE_LABELS[stage]} figure={String(stats.by_stage[stage])} />
          ))}
        </ul>
      </Section>

      <Section id="rates" title="Rates and average score">
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <RateTile label="Response rate" rate={stats.response_rate} />
          <RateTile label="Offer rate" rate={stats.offer_rate} />
          <RateTile label="Interview to offer" rate={stats.interview_to_offer} />
          {stats.average_score === null ? (
            <Tile label="Average match score" figure="—" hint={NOT_YET} />
          ) : (
            <Tile label="Average match score" figure={String(stats.average_score)} />
          )}
        </ul>
      </Section>

      {/* weekly is missing only in a reply from a backend not yet updated, during a deploy */}
      {stats.weekly && (
        <Section id="weekly" title="Applications sent per week">
          <WeeklyChart weeks={stats.weekly} />
        </Section>
      )}

      {nothingDue ? (
        <Section id="attention" title="Needs attention">
          <p className="text-muted">Nothing needs your attention.</p>
        </Section>
      ) : (
        <>
          <AttentionList
            id="follow-ups-due"
            title="Follow-ups due in the next 3 days"
            apps={stats.follow_ups_due}
            when={(app) => (app.follow_up_date ? `Follow up by ${formatDay(app.follow_up_date)}` : "")}
          />
          <AttentionList
            id="overdue"
            title="Overdue follow-ups"
            apps={stats.overdue}
            when={(app) => (app.follow_up_date ? `Follow-up was due ${formatDay(app.follow_up_date)}` : "")}
          />
          <AttentionList
            id="stale"
            title="No change for 14 days"
            apps={stats.stale}
            when={(app) => `Last updated ${formatUploadDate(app.updated_at)}`}
          />
        </>
      )}

      {stats.by_resume.length > 0 && <ResumeTable rows={stats.by_resume} />}
    </>
  );
}

export function Dashboard() {
  const [state, setState] = useState<DashboardState>({ status: "loading" });

  useEffect(() => {
    fetchStats(setState);
  }, []);

  function retry() {
    setState({ status: "loading" });
    fetchStats(setState);
  }

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-title font-bold tracking-tight">Dashboard</h1>
      </header>

      {state.status === "loading" && (
        <p role="status" className="text-muted">
          Loading dashboard…
        </p>
      )}
      {state.status === "error" && (
        <div className="flex flex-col items-start gap-3">
          <Alert tone="error">{state.message}</Alert>
          <Button variant="secondary" onClick={retry}>
            Try again
          </Button>
        </div>
      )}
      {state.status === "ready" && state.stats.total === 0 && (
        <div className="flex flex-col items-start gap-2">
          <p className="text-muted">No applications yet.</p>
          <TextLink href="/match/new" className="inline-flex min-h-11 items-center text-sm">
            Start a new match
          </TextLink>
        </div>
      )}
      {state.status === "ready" && state.stats.total > 0 && <Overview stats={state.stats} />}
    </div>
  );
}
