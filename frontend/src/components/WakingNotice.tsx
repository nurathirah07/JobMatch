"use client";

import { useEffect, useState } from "react";

import { Alert } from "@/components/ui/Alert";
import { subscribeSlowRequests } from "@/lib/api";

/**
 * The free Render server sleeps after 15 quiet minutes, and the first request then takes up to a minute.
 * While any request has been open for 3 seconds, this says so at the bottom of every page.
 */
export function WakingNotice() {
  const [slow, setSlow] = useState(false);

  useEffect(() => subscribeSlowRequests(setSlow), []);

  if (!slow) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4">
      <div className="pointer-events-auto w-full max-w-md">
        <Alert tone="info">Waking the server… The first request after a quiet spell can take up to a minute.</Alert>
      </div>
    </div>
  );
}
