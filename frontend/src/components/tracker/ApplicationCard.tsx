"use client";

import { useDraggable } from "@dnd-kit/core";
import { useId } from "react";

import { StageLine } from "@/components/tracker/StageLine";
import { CONTROL_CLASS } from "@/components/ui/TextField";
import { TextLink } from "@/components/ui/TextLink";
import { STAGE_LABELS, STAGES } from "@/lib/stages";
import type { Application, Stage } from "@/lib/types";

export const cardDragId = (id: number) => `application-${id}`;

const CARD_CLASS = "flex flex-col gap-3 rounded-card border border-border bg-surface p-4";

/** What a card shows; the drag overlay shows the same without the controls. */
export function CardSummary({ app }: { app: Application }) {
  return (
    <>
      <div className="flex flex-col gap-1">
        <h3 className="text-lg font-semibold wrap-break-word">
          <TextLink href={`/applications/${app.id}`} className="inline-flex min-h-11 items-center">
            {app.job.title}
          </TextLink>
        </h3>
        <p className="text-sm text-muted wrap-break-word">{app.job.company}</p>
        <p className="text-sm tabular-nums">{app.match ? `Score ${app.match.total_score}` : "No score"}</p>
      </div>
      <StageLine app={app} />
    </>
  );
}

export function DraggedCard({ app }: { app: Application }) {
  return (
    <div className={`${CARD_CLASS} cursor-grabbing`}>
      <CardSummary app={app} />
    </div>
  );
}

/**
 * A card on the board. The whole card is the drag handle for mouse and touch; keyboard and
 * screen-reader users move it with the Move to menu (M3 plan T4), so the card is not a button itself.
 */
export function ApplicationCard({ app, onMove }: { app: Application; onMove: (id: number, stage: Stage) => void }) {
  const selectId = useId();
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: cardDragId(app.id) });

  return (
    <li ref={setNodeRef} {...listeners} className={`${CARD_CLASS} touch-manipulation ${isDragging ? "opacity-40" : ""}`}>
      <CardSummary app={app} />
      <div className="flex items-center gap-2">
        <label htmlFor={selectId} className="flex-none text-sm text-muted">
          Move<span className="sr-only"> &quot;{app.job.title}&quot;</span> to
        </label>
        <select
          id={selectId}
          value={app.stage}
          onChange={(event) => onMove(app.id, event.target.value as Stage)}
          className={`min-h-11 min-w-0 flex-1 ${CONTROL_CLASS}`}
        >
          {STAGES.map((stage) => (
            <option key={stage} value={stage}>
              {STAGE_LABELS[stage]}
            </option>
          ))}
        </select>
      </div>
    </li>
  );
}
