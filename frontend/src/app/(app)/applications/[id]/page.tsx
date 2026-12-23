import { Suspense } from "react";

import { ApplicationDetail } from "@/components/applications/ApplicationDetail";

// ApplicationDetail reads the [id] param with useParams, which needs a Suspense
// boundary under Cache Components (see Next.js docs: use-params.md).
export default function ApplicationPage() {
  return (
    <Suspense
      fallback={
        <p role="status" className="text-muted">
          Loading application…
        </p>
      }
    >
      <ApplicationDetail />
    </Suspense>
  );
}
