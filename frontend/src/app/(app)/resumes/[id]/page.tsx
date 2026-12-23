import { Suspense } from "react";

import { ResumeView } from "@/components/ResumeView";

// ResumeView reads the [id] param with useParams, which needs a Suspense
// boundary under Cache Components (see Next.js docs: use-params.md).
export default function ResumePage() {
  return (
    <Suspense
      fallback={
        <p role="status" className="text-muted">
          Loading resume…
        </p>
      }
    >
      <ResumeView />
    </Suspense>
  );
}
