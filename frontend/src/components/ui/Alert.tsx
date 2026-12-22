import type { ReactNode } from "react";

import { Stop } from "@/components/ui/Stop";

type Tone = "error" | "info" | "success";

const TONE_CLASSES: Record<Tone, string> = {
  error: "border-danger/40 text-danger",
  info: "border-border text-text",
  success: "border-border text-text",
};

export function Alert({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`flex items-start gap-3 rounded-control border bg-surface px-4 py-3 text-sm ${TONE_CLASSES[tone]}`}
    >
      {tone === "success" && <Stop state="reached" className="mt-0.5" />}
      <div>{children}</div>
    </div>
  );
}
