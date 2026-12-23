import { Stop } from "@/components/ui/Stop";

/** Where the "You are here" label sits over the marker, so it never runs off the rail's ends. */
function labelPosition(score: number): string {
  if (score < 12) return "left-0 -translate-x-1.75";
  if (score > 88) return "right-0 translate-x-1.75";
  return "left-0 -translate-x-1/2";
}

/** The match score as "You are here" on a route line from 0 to 100 (DESIGN.md, The route line). */
export function ScoreLine({ score }: { score: number }) {
  return (
    <section
      aria-label={`Match score: ${score} out of 100`}
      className="flex flex-col gap-6 rounded-card border border-border bg-surface p-6"
    >
      <p className="flex items-baseline gap-3">
        <span className="text-score font-bold tabular-nums">{score}</span>
        <span className="text-muted">out of 100</span>
      </p>
      <div aria-hidden="true" className="flex flex-col gap-2 pt-7">
        <div className="relative h-3.5">
          <span className="absolute inset-x-0 top-1/2 -translate-y-1/2 border-t-4 border-dashed border-dash" />
          <span className="absolute left-0 top-1/2 h-1 -translate-y-1/2 bg-accent" style={{ width: `${score}%` }} />
          <span className="absolute top-0 w-0" style={{ left: `${score}%` }}>
            <span
              className={`absolute bottom-full mb-2 text-label font-semibold whitespace-nowrap ${labelPosition(score)}`}
            >
              You are here
            </span>
            <Stop state="reached" className="absolute top-0 left-0 -translate-x-1/2" />
          </span>
        </div>
        <div className="flex justify-between text-label text-muted tabular-nums">
          <span>0</span>
          <span>50</span>
          <span>100</span>
        </div>
      </div>
    </section>
  );
}
