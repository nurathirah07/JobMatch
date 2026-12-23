import { percent, weights } from "@/lib/score";
import type { Match } from "@/lib/types";

const CELL = "py-3 pr-4 align-top last:pr-0";
const WEIGHT_CELL = `${CELL} text-right tabular-nums`;

/** The three part scores with their weights, and the total they add up to. */
export function ScoreBreakdown({ match }: { match: Match }) {
  const hasSkills = match.keyword_score !== null;
  const weight = weights(hasSkills);
  const skillTotal = match.matched.length + match.missing.length;

  const rows = [
    {
      part: "Skills",
      result:
        match.keyword_score === null
          ? "No known skills in this job"
          : `${match.matched.length} of ${skillTotal} found (${percent(match.keyword_score)}%)`,
      weight: weight.skills,
    },
    { part: "Text similarity", result: `${percent(match.similarity_score)}%`, weight: weight.similarity },
    {
      part: "Sections",
      result: `${match.sections_found.length} of 4 found (${percent(match.section_score)}%)`,
      weight: weight.sections,
    },
  ];

  return (
    <section aria-labelledby="score-breakdown-caption" className="rounded-card border border-border bg-surface p-6">
      <table className="w-full border-collapse text-sm">
        <caption id="score-breakdown-caption" className="pb-3 text-left text-xl font-semibold">How the score is made</caption>
        <thead>
          <tr className="border-b border-border text-left text-muted">
            <th scope="col" className={`${CELL} font-semibold`}>
              Part
            </th>
            <th scope="col" className={`${CELL} font-semibold`}>
              Result
            </th>
            <th scope="col" className={`${WEIGHT_CELL} font-semibold`}>
              Weight
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.part} className="border-b border-border">
              <th scope="row" className={`${CELL} text-left font-normal`}>
                {row.part}
              </th>
              <td className={`${CELL} tabular-nums`}>{row.result}</td>
              <td className={WEIGHT_CELL}>{row.weight}%</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="font-semibold">
            <th scope="row" className={`${CELL} text-left`}>
              Total
            </th>
            <td className={`${CELL} tabular-nums`} colSpan={2}>
              {match.total_score} out of 100
            </td>
          </tr>
        </tfoot>
      </table>
    </section>
  );
}
