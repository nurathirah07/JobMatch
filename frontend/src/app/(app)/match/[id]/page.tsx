import { Suspense } from "react";

import { MatchResult } from "@/components/match/MatchResult";

// MatchResult reads the [id] param with useParams, which needs a Suspense
// boundary under Cache Components (see Next.js docs: use-params.md).
export default function MatchPage() {
  return (
    <Suspense
      fallback={
        <p role="status" className="text-muted">
          Loading match…
        </p>
      }
    >
      <MatchResult />
    </Suspense>
  );
}
