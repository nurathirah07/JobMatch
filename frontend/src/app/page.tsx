import Link from "next/link";

import { Logo } from "@/components/Logo";
import { DemoButton } from "@/components/landing/DemoButton";
import { MissingSkillsDiff } from "@/components/match/MissingSkillsDiff";
import { ScoreLine } from "@/components/match/ScoreLine";
import { buttonClass } from "@/components/ui/Button";
import { TextLink } from "@/components/ui/TextLink";

export default function Home() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-12 px-4 py-4 sm:px-8">
      <header className="flex items-center justify-between gap-4">
        <Logo href="/" />
        <TextLink href="/login" className="inline-flex min-h-11 items-center text-sm">
          Log in
        </TextLink>
      </header>
      <main className="grid flex-1 items-center gap-12 pb-12 min-[950px]:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]">
        <div className="flex max-w-xl flex-col gap-6">
          <h1 className="text-title font-bold tracking-tight">See how well your resume fits the job, before you apply</h1>
          <p className="text-lg text-muted">
            JobMatch scores your resume against a job post from 0 to 100, lists the skills the post asks for that your
            resume is missing, and keeps every application on one board.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Link href="/register" className={buttonClass("primary")}>
              Create account
            </Link>
            <Link href="/login" className={buttonClass("secondary")}>
              Log in
            </Link>
          </div>
          <DemoButton />
        </div>
        <section aria-labelledby="sample-result-heading" className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 id="sample-result-heading" className="text-xl font-semibold">
              Sample result
            </h2>
            <p className="text-sm text-muted">Junior Backend Developer</p>
          </div>
          <ScoreLine score={72} />
          <MissingSkillsDiff missing={["Docker", "Kubernetes"]} />
        </section>
      </main>
    </div>
  );
}
