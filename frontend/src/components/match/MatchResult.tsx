"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

import { MissingSkillsDiff } from "@/components/match/MissingSkillsDiff";
import { Suggestions } from "@/components/match/Suggestions";
import { SaveApplication } from "@/components/match/SaveApplication";
import { ScoreBreakdown } from "@/components/match/ScoreBreakdown";
import { ScoreLine } from "@/components/match/ScoreLine";
import { SkillsRoute } from "@/components/match/SkillsRoute";
import { Alert } from "@/components/ui/Alert";
import { TextLink } from "@/components/ui/TextLink";
import { getMatch } from "@/lib/endpoints";
import { errorMessage } from "@/lib/forms";
import { parseId } from "@/lib/params";
import type { Match } from "@/lib/types";

const NOT_FOUND = "Match not found.";
const LINK_ROW = "inline-flex min-h-11 items-center";

type Loaded = { id: number; match: Match } | { id: number; error: string };

export function MatchResult() {
  const id = parseId(useParams<{ id: string }>().id);
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    if (id === null) return;
    let cancelled = false;
    getMatch(id).then(
      (match) => {
        if (!cancelled) setLoaded({ id, match });
      },
      (error) => {
        if (!cancelled) setLoaded({ id, error: errorMessage(error) });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [id]);

  const error = id === null ? NOT_FOUND : loaded?.id === id && "error" in loaded ? loaded.error : null;
  if (error) {
    return (
      <div className="flex flex-col items-start gap-4">
        <Alert tone="error">{error}</Alert>
        <TextLink href="/match/new" className={`${LINK_ROW} text-sm`}>
          Start a new match
        </TextLink>
      </div>
    );
  }
  if (!loaded || loaded.id !== id || !("match" in loaded)) {
    return (
      <p role="status" className="text-muted">
        Loading match…
      </p>
    );
  }

  const { match } = loaded;
  const { job, resume } = match;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-title font-bold tracking-tight wrap-break-word">{job.title}</h1>
        <p className="text-muted wrap-break-word">{job.location ? `${job.company}, ${job.location}` : job.company}</p>
        <div className="flex flex-wrap gap-x-6 text-sm">
          {job.url && (
            <TextLink href={job.url} target="_blank" rel="noopener noreferrer" className={LINK_ROW}>
              View job post<span className="sr-only"> (opens in a new tab)</span>
            </TextLink>
          )}
          <p className="inline-flex items-center gap-1">
            Resume:{" "}
            <TextLink href={`/resumes/${resume.id}`} className={LINK_ROW}>
              {resume.label}
            </TextLink>
          </p>
        </div>
        <SaveApplication matchId={match.id} applicationId={match.application_id} />
      </header>

      <div className="grid items-start gap-8 min-[950px]:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-6">
          {match.warning && <Alert tone="info">{match.warning}</Alert>}
          <ScoreLine score={match.total_score} />
          <ScoreBreakdown match={match} />
          {match.missing.length > 0 ? (
            <>
              <MissingSkillsDiff missing={match.missing} />
              <Suggestions matchId={match.id} missing={match.missing} saved={match.suggestions} />
            </>
          ) : (
            match.keyword_score === 1 && <Alert tone="success">Your resume has every skill this job names.</Alert>
          )}
        </div>
        <SkillsRoute matched={match.matched} missing={match.missing} />
      </div>
    </div>
  );
}
