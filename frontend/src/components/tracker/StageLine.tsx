import { Stop } from "@/components/ui/Stop";
import { furthestStage, LINE_STAGES, stageText } from "@/lib/stages";
import type { Application } from "@/lib/types";

/** Saved, Applied, Interview, Offer as stops on a line; the stage is written under it (DESIGN.md, The route line). */
export function StageLine({ app }: { app: Pick<Application, "stage" | "responded" | "date_applied"> }) {
  const reached = LINE_STAGES.indexOf(furthestStage(app));

  return (
    <div className="flex flex-col gap-2">
      <div aria-hidden="true" className="flex items-center">
        {LINE_STAGES.map((stage, index) => (
          <span key={stage} className={`flex items-center ${index > 0 ? "flex-1" : ""}`}>
            {index > 0 && (
              <span className={index <= reached ? "h-1 flex-1 bg-accent" : "flex-1 border-t-4 border-dashed border-dash"} />
            )}
            <Stop state={index <= reached ? "reached" : "missing"} />
          </span>
        ))}
      </div>
      <p className="text-label text-muted">{stageText(app)}</p>
    </div>
  );
}
