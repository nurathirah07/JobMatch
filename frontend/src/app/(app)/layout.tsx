"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";

import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/lib/auth";

export default function AppLayout({ children }: { children: ReactNode }) {
  const { status, signedOutTo } = useAuth();
  const router = useRouter();

  useEffect(() => {
    // After a sign-out the visitor goes where logout sent them, such as the landing page after deleting the account.
    if (status === "anonymous") router.replace(signedOutTo);
  }, [status, signedOutTo, router]);

  // The page is always rendered, only hidden until the login check passes:
  // Next.js prerenders it on the server, where the check never finishes, and
  // flags a segment that is missing from that render.
  const ready = status === "authenticated";
  return (
    <>
      {!ready && (
        <p role="status" className="p-6 text-sm text-muted">
          Loading…
        </p>
      )}
      <div hidden={!ready} className="flex flex-1 flex-col">
        <AppShell>{children}</AppShell>
      </div>
    </>
  );
}
