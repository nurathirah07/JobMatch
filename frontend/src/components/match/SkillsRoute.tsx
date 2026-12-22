import { Stop } from "@/components/ui/Stop";

type RouteStop = { skill: string; reached: boolean };

/** The rail from one stop down to the next: yellow between reached stops, dashed grey into a missing one. */
function Rail({ toReached }: { toReached: boolean }) {
  const line = toReached ? "w-1 bg-accent" : "w-0 border-l-4 border-dashed border-dash";
  return <span aria-hidden="true" className={`absolute top-3 -bottom-7 left-1/2 -translate-x-1/2 ${line}`} />;
}

/** The skills a job asks for as a vertical route: matched skills first, then the missing ones. */
export function SkillsRoute({ matched, missing }: { matched: string[]; missing: string[] }) {
  const stops: RouteStop[] = [
    ...matched.map((skill) => ({ skill, reached: true })),
    ...missing.map((skill) => ({ skill, reached: false })),
  ];

  return (
    <section aria-labelledby="skills-route-heading" className="flex flex-col gap-5 rounded-card border border-border bg-surface p-6">
      <div className="flex flex-col gap-1">
        <h2 id="skills-route-heading" className="text-xl font-semibold">
          Skills this job asks for
        </h2>
        {stops.length > 0 && (
          <p className="text-sm text-muted tabular-nums">
            {matched.length} of {stops.length} are on your resume
          </p>
        )}
      </div>
      {stops.length === 0 ? (
        <p className="text-muted">This job names no skills JobMatch knows.</p>
      ) : (
        <ol className="flex flex-col">
          {stops.map((stop, index) => {
            const next = stops[index + 1];
            return (
              <li key={stop.skill} className="flex gap-3 pb-4 last:pb-0">
                <span className="relative flex w-3.5 flex-none justify-center">
                  {next && <Rail toReached={stop.reached && next.reached} />}
                  <span className="relative flex h-6 items-center">
                    <Stop state={stop.reached ? "reached" : "missing"} />
                  </span>
                </span>
                {stop.reached ? (
                  <span className="min-w-0 wrap-break-word">{stop.skill}</span>
                ) : (
                  <span className="min-w-0 text-muted wrap-break-word">{stop.skill}, not on your resume</span>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
