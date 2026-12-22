import type { ReactNode } from "react";

type Tone = "error" | "info" | "success";

const TONE_CLASSES: Record<Tone, string> = {
  error: "border-danger/40 text-danger",
  info: "border-border text-text",
  success: "border-accent/40 text-text",
};

export function Alert({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`rounded-control border bg-bg px-4 py-3 text-sm ${TONE_CLASSES[tone]}`}>
      {children}
    </div>
  );
}
