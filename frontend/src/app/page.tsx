import Link from "next/link";

const LINK_BASE =
  "inline-flex min-h-11 items-center justify-center rounded-control px-4 text-sm font-medium transition-colors duration-[120ms] ease-out-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-16">
      <h1 className="text-[28px] font-bold tracking-[-0.03em]">JobMatch</h1>
      <p className="text-muted">Score your resume against a job description, see the missing skills, and track every application.</p>
      <div className="flex flex-wrap gap-3">
        <Link href="/register" className={`${LINK_BASE} bg-accent text-on-accent hover:bg-accent/90`}>
          Create account
        </Link>
        <Link href="/login" className={`${LINK_BASE} border border-border hover:bg-surface`}>
          Log in
        </Link>
      </div>
    </main>
  );
}
