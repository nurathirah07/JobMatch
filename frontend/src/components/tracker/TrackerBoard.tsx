"use client";

import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import { useEffect, useId, useState } from "react";

import { ApplicationCard, DraggedCard, cardDragId } from "@/components/tracker/ApplicationCard";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { TextLink } from "@/components/ui/TextLink";
import { groupByStage, moveTo, stageFromDrop } from "@/lib/board";
import { listApplications, updateApplication } from "@/lib/endpoints";
import { errorMessage } from "@/lib/forms";
import { STAGE_LABELS, STAGES } from "@/lib/stages";
import type { Application, Stage } from "@/lib/types";

type BoardState = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; apps: Application[] };

function fetchApplications(setState: (state: BoardState) => void) {
  listApplications().then(
    (apps) => setState({ status: "ready", apps }),
    (error) => setState({ status: "error", message: errorMessage(error) }),
  );
}

function Column({
  stage,
  apps,
  onMove,
  focusId,
}: {
  stage: Stage;
  apps: Application[];
  onMove: (id: number, stage: Stage) => void;
  focusId: number | null;
}) {
  const labelId = useId();
  const { setNodeRef, isOver } = useDroppable({ id: stage });

  return (
    <section
      ref={setNodeRef}
      aria-labelledby={labelId}
      className={`flex flex-col gap-3 rounded-card p-2 transition-colors duration-150 ease-out-soft ${isOver ? "bg-track" : ""}`}
    >
      <div className="flex items-baseline justify-between gap-4 px-2">
        <h2 id={labelId} className="text-xl font-semibold">
          {STAGE_LABELS[stage]}
        </h2>
        <p className="text-sm text-muted tabular-nums">
          <span aria-hidden="true">{apps.length}</span>
          <span className="sr-only">
            {apps.length} {apps.length === 1 ? "application" : "applications"}
          </span>
        </p>
      </div>
      {apps.length === 0 ? (
        <p className="rounded-card border-2 border-dashed border-dash px-4 py-6 text-center text-sm text-muted">Nothing here yet</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {apps.map((app) => (
            <ApplicationCard key={app.id} app={app} onMove={onMove} focusOnMount={app.id === focusId} />
          ))}
        </ul>
      )}
    </section>
  );
}

export function TrackerBoard() {
  const [state, setState] = useState<BoardState>({ status: "loading" });
  const [actionError, setActionError] = useState<string | null>(null);
  // The card last moved with its menu, which takes focus when it mounts in its new column.
  const [focusId, setFocusId] = useState<number | null>(null);
  const [moveNote, setMoveNote] = useState("");
  const [dragged, setDragged] = useState<Application | null>(null);
  // Mouse and touch only (M3 plan T4). A short travel before a drag lets a click open the card's link,
  // and a long press before a touch drag lets a swipe scroll the board.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
  );

  useEffect(() => {
    fetchApplications(setState);
  }, []);

  function retry() {
    setState({ status: "loading" });
    fetchApplications(setState);
  }

  const apps = state.status === "ready" ? state.apps : [];
  const byDragId = (id: UniqueIdentifier) => apps.find((app) => cardDragId(app.id) === id);
  const titleOf = (id: UniqueIdentifier) => byDragId(id)?.job.title ?? "the card";
  const stageName = (id: UniqueIdentifier | undefined) => {
    const stage = stageFromDrop(id);
    return stage ? STAGE_LABELS[stage] : "no column";
  };

  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${titleOf(active.id)}.`,
    onDragOver: ({ active, over }) => `${titleOf(active.id)} is over ${stageName(over?.id)}.`,
    onDragEnd: ({ active, over }) => `Moved ${titleOf(active.id)} to ${stageName(over?.id)}.`,
    onDragCancel: ({ active }) => `Moving ${titleOf(active.id)} was cancelled.`,
  };

  async function move(id: number, stage: Stage) {
    const before = apps.find((app) => app.id === id);
    if (!before || before.stage === stage) return;
    setActionError(null);
    setState({ status: "ready", apps: moveTo(apps, id, stage, new Date().toISOString()) });
    const replace = (next: Application) =>
      setState((current) =>
        current.status === "ready" ? { ...current, apps: current.apps.map((app) => (app.id === id ? next : app)) } : current,
      );
    try {
      replace(await updateApplication(id, { stage }));
    } catch (error) {
      replace(before);
      setMoveNote("");
      setActionError(`Could not move "${before.job.title}". ${errorMessage(error)}`);
    }
  }

  function moveFromMenu(id: number, stage: Stage) {
    const app = apps.find((candidate) => candidate.id === id);
    if (!app || app.stage === stage) return;
    setFocusId(id);
    setMoveNote(`Moved "${app.job.title}" to ${STAGE_LABELS[stage]}.`);
    void move(id, stage);
  }

  function onDragStart({ active }: DragStartEvent) {
    setFocusId(null);
    setDragged(byDragId(active.id) ?? null);
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    setDragged(null);
    const app = byDragId(active.id);
    const stage = stageFromDrop(over?.id);
    if (app && stage) void move(app.id, stage);
  }

  const count = apps.length;
  const columns = groupByStage(apps);

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-title font-bold tracking-tight">Tracker</h1>
        {state.status === "ready" && (
          <p className="text-muted tabular-nums">
            {count} {count === 1 ? "application" : "applications"}
          </p>
        )}
      </header>

      {state.status === "loading" && (
        <p role="status" className="text-muted">
          Loading applications…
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
      {state.status === "ready" && count === 0 && (
        <div className="flex flex-col items-start gap-2">
          <p className="text-muted">No applications yet. Run a match, then press Save as application to add the job here.</p>
          <TextLink href="/match/new" className="inline-flex min-h-11 items-center text-sm">
            Start a new match
          </TextLink>
        </div>
      )}
      {state.status === "ready" && count > 0 && (
        <div className="flex flex-col gap-4">
          {actionError && <Alert tone="error">{actionError}</Alert>}
          <p role="status" className="sr-only">
            {moveNote}
          </p>
          <DndContext
            sensors={sensors}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
            onDragCancel={() => setDragged(null)}
            accessibility={{
              announcements,
              screenReaderInstructions: { draggable: "To move this card with the keyboard, use its Move to menu." },
            }}
          >
            {/* relative: the cards' sr-only text is absolutely positioned, and must scroll and clip with the board */}
            <div className="relative grid auto-cols-[minmax(12.5rem,1fr)] grid-flow-col gap-4 overflow-x-auto pb-2">
              {STAGES.map((stage) => (
                <Column key={stage} stage={stage} apps={columns[stage]} onMove={moveFromMenu} focusId={focusId} />
              ))}
            </div>
            <DragOverlay>{dragged ? <DraggedCard app={dragged} /> : null}</DragOverlay>
          </DndContext>
        </div>
      )}
    </div>
  );
}
