import Link from "next/link";

import { buttonClass } from "@/components/ui/Button";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-16">
      <h1 className="text-title font-bold tracking-tight">JobMatch</h1>
      <p className="text-muted">Score your resume against a job description, see the missing skills, and track every application.</p>
      <div className="flex flex-wrap gap-3">
        <Link href="/register" className={buttonClass("primary")}>
          Create account
        </Link>
        <Link href="/login" className={buttonClass("secondary")}>
          Log in
        </Link>
      </div>
    </main>
  );
}
