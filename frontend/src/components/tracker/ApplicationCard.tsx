"use client";

import { useDraggable } from "@dnd-kit/core";
import { useEffect, useRef, useState } from "react";

import { StageLine } from "@/components/tracker/StageLine";
import { Button } from "@/components/ui/Button";
import { SelectField } from "@/components/ui/SelectField";
import { TextLink } from "@/components/ui/TextLink";
import { STAGE_LABELS, STAGES } from "@/lib/stages";
import type { Application, Stage } from "@/lib/types";

export const cardDragId = (id: number) => `application-${id}`;

const STAGE_OPTIONS = STAGES.map((stage) => ({ value: stage, label: STAGE_LABELS[stage] }));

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
 * The menu only picks a stage: arrow keys on a closed select fire change in some browsers, so the
 * card moves when the Move button is pressed. A card that moves columns mounts again, so
 * `focusOnMount` puts focus back on its menu after a menu move.
 */
export function ApplicationCard({
  app,
  onMove,
  focusOnMount = false,
}: {
  app: Application;
  onMove: (id: number, stage: Stage) => void;
  focusOnMount?: boolean;
}) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: cardDragId(app.id) });
  const [choice, setChoice] = useState<Stage>(app.stage);
  const selectRef = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    if (focusOnMount) selectRef.current?.focus();
  }, [focusOnMount]);

  return (
    <li ref={setNodeRef} {...listeners} className={`${CARD_CLASS} touch-manipulation ${isDragging ? "opacity-40" : ""}`}>
      <CardSummary app={app} />
      <SelectField
        ref={selectRef}
        label={
          <>
            Move<span className="sr-only"> &quot;{app.job.title}&quot;</span> to
          </>
        }
        value={choice}
        onChange={(event) => setChoice(event.target.value as Stage)}
        options={STAGE_OPTIONS}
      />
      {choice !== app.stage && (
        <Button variant="secondary" className="self-start" onClick={() => onMove(app.id, choice)}>
          Move<span className="sr-only"> &quot;{app.job.title}&quot;</span> to {STAGE_LABELS[choice]}
        </Button>
      )}
    </li>
  );
}
