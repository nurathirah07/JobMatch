type StopState = "reached" | "missing";

const STATE_CLASSES: Record<StopState, string> = {
  reached: "border-text",
  missing: "border-dashed border-dash",
};

/** A station stop from the route line: solid when reached, dashed when still missing. */
export function Stop({ state, className = "" }: { state: StopState; className?: string }) {
  return <span aria-hidden="true" className={`inline-block size-3.5 flex-none rounded-full border-3 bg-surface ${STATE_CLASSES[state]} ${className}`} />;
}
