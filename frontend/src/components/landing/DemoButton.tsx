"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/lib/auth";
import { errorMessage } from "@/lib/forms";

/**
 * Logs in to the public demo account (M3 plan T10). Shown only when both demo settings are set.
 * The settings are written out in full so Next.js inlines them at build time.
 */
export function DemoButton() {
  const email = process.env.NEXT_PUBLIC_DEMO_EMAIL;
  const password = process.env.NEXT_PUBLIC_DEMO_PASSWORD;
  const { login } = useAuth();
  const router = useRouter();
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!email || !password) return null;

  async function openDemo() {
    setError(null);
    setOpening(true);
    try {
      // Through the auth context, so the app pages see the demo user as logged in.
      await login(email!, password!);
      // Stays "opening" while the dashboard loads, so it cannot be pressed twice.
      router.push("/dashboard");
    } catch (caught) {
      setError(errorMessage(caught));
      setOpening(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-2">
      {error && <Alert tone="error">{error}</Alert>}
      <Button variant="quiet" onClick={openDemo} loading={opening}>
        Try the demo account
      </Button>
      <p className="text-sm text-muted">The demo account is shared: anything you add there, such as a resume, can be seen by other visitors.</p>
    </div>
  );
}
