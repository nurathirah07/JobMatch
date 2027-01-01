"use client";

import { Bar, BarChart, LabelList, ResponsiveContainer, XAxis } from "recharts";

import { formatWeek } from "@/lib/format";
import type { WeekCount } from "@/lib/types";

/**
 * Applications sent per week (FR-20). One series, so bars wear the accent and no legend.
 * The yellow is too light to stand on white alone, so every bar carries its count in the
 * text colour and the y axis is left out. On a narrow screen some week labels are skipped
 * rather than overlap. The same numbers sit in a visually hidden table
 * for screen readers; the chart itself is hidden from them.
 */
export function WeeklyChart({ weeks }: { weeks: WeekCount[] }) {
  if (weeks.every((week) => week.count === 0)) {
    return <p className="text-muted">No applications sent in the last 8 weeks.</p>;
  }
  const data = weeks.map((week) => ({ label: formatWeek(week.week_start), count: week.count }));

  return (
    // relative: the sr-only table is absolutely positioned and must stay inside the card
    <div className="relative rounded-card border border-border bg-surface p-6">
      <div aria-hidden="true" className="h-50">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 24, right: 0, bottom: 0, left: 0 }} accessibilityLayer={false}>
            <XAxis
              dataKey="label"
              interval="preserveStartEnd"
              minTickGap={8}
              tickLine={false}
              axisLine={{ stroke: "var(--color-border)" }}
              tick={{ fill: "var(--color-muted)", className: "text-label" }}
            />
            <Bar dataKey="count" fill="var(--color-accent)" radius={[4, 4, 0, 0]} maxBarSize={40} isAnimationActive={false}>
              <LabelList dataKey="count" position="top" fill="var(--color-text)" className="text-sm tabular-nums" />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="sr-only">
        <table>
          <caption>Applications sent per week</caption>
          <thead>
            <tr>
              <th scope="col">Week of</th>
              <th scope="col">Applications</th>
            </tr>
          </thead>
          <tbody>
            {data.map((row) => (
              <tr key={row.label}>
                <th scope="row">{row.label}</th>
                <td>{row.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
