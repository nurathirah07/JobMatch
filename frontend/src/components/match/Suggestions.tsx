"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { FIELD_HINT_CLASS, FIELD_LABEL_CLASS } from "@/components/ui/TextField";
import { requestSuggestions } from "@/lib/endpoints";
import { errorMessage } from "@/lib/forms";
import type { Suggestion } from "@/lib/types";

/** What Gemini writes instead of a fact it does not have (M4 plan U3). */
const PLACEHOLDER = /(\[add (?:number|detail)\])/;

/** The rewrite as text, with each placeholder highlighted. Never parsed as HTML (D4). */
function Rewritten({ text }: { text: string }) {
  return text.split(PLACEHOLDER).map((part, index) =>
    PLACEHOLDER.test(part) ? (
      <mark key={index} className="rounded-xs bg-accent px-0.5 text-on-accent">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

function DiffLine({ number, sign, className, children }: { number: number; sign: string; className: string; children: ReactNode }) {
  return (
    <li className={`flex ${className}`}>
      <span aria-hidden="true" className="w-12 flex-none pr-3 text-right text-muted tabular-nums">
        {number}
      </span>
      <span aria-hidden="true" className="w-5 flex-none">
        {sign}
      </span>
      <span className="min-w-0 flex-1 pr-6 wrap-break-word">{children}</span>
    </li>
  );
}

function Rewrite({ suggestion, number }: { suggestion: Suggestion; number: number }) {
  return (
    <li className="border-b border-border">
      <ol className="py-2 font-mono text-diff">
        <DiffLine number={number} sign="-" className="bg-remove-bg text-remove-text">
          <span className="sr-only">Now: </span>
          {suggestion.original}
        </DiffLine>
        <DiffLine number={number} sign="+" className="bg-add-bg text-add-text">
          <span className="sr-only">Suggested: </span>
          <Rewritten text={suggestion.rewritten} />
        </DiffLine>
      </ol>
      <div className="flex flex-col gap-1 border-t border-border px-6 py-3 text-sm text-muted">
        <p>Adds: {suggestion.added_keywords.join(", ")}</p>
        {PLACEHOLDER.test(suggestion.rewritten) && <p>Replace each highlighted part with a real detail, or remove it.</p>}
      </div>
    </li>
  );
}

/**
 * FR-12: the user ticks the missing skills they really have, and Gemini rewrites resume bullets with only those.
 * Shown under the missing skills; a saved answer shows on load.
 */
export function Suggestions({ matchId, missing, saved }: { matchId: number; missing: string[]; saved: Suggestion[] | null }) {
  const headingId = useId();
  const hintId = useId();
  const [results, setResults] = useState<Suggestion[] | null>(saved);
  const [asking, setAsking] = useState(saved === null);
  const [ticked, setTicked] = useState<string[]>([]);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const questionRef = useRef<HTMLFieldSetElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  // Set when the view switches, so focus lands in the new view once it is shown.
  const moveFocus = useRef(false);

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    if (asking) questionRef.current?.querySelector("input")?.focus();
    else resultsRef.current?.focus();
  }, [asking]);

  function toggle(skill: string) {
    setTicked((current) => (current.includes(skill) ? current.filter((item) => item !== skill) : [...current, skill]));
  }

  async function ask() {
    setError(null);
    setWaiting(true);
    try {
      // In the order the skills are listed, not the order they were ticked.
      const answer = await requestSuggestions(
        matchId,
        missing.filter((skill) => ticked.includes(skill)),
      );
      setResults(answer);
      moveFocus.current = true;
      setAsking(false);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setWaiting(false);
    }
  }

  function askAgain() {
    setError(null);
    moveFocus.current = true;
    setAsking(true);
  }

  return (
    <section aria-labelledby={headingId} className="overflow-hidden rounded-card border border-border bg-surface">
      <div className="border-b border-border px-6 py-4">
        <h2 id={headingId} className="text-xl font-semibold">
          Rewrite suggestions
        </h2>
      </div>

      {asking ? (
        <div className="flex flex-col gap-4 px-6 py-4">
          <fieldset ref={questionRef} aria-describedby={hintId} className="flex flex-col gap-2">
            {/* A legend sits outside the fieldset's flex content, so the gap below it is a margin. */}
            <legend className={`mb-2 ${FIELD_LABEL_CLASS}`}>Do you have these skills?</legend>
            <p id={hintId} className={FIELD_HINT_CLASS}>
              Gemini receives your experience and project bullets and the skills you tick, never your name or contact details.
            </p>
            <div className="flex flex-wrap gap-x-6">
              {missing.map((skill) => (
                <label key={skill} className="inline-flex min-h-11 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={ticked.includes(skill)}
                    onChange={() => toggle(skill)}
                    disabled={waiting}
                    className="size-4 accent-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text"
                  />
                  {skill}
                </label>
              ))}
            </div>
          </fieldset>
          {error && <Alert tone="error">{error}</Alert>}
          <Button onClick={ask} loading={waiting} disabled={ticked.length === 0} className="self-start">
            Suggest rewrites
          </Button>
          {waiting && (
            <p role="status" className="text-muted">
              Asking Gemini…
            </p>
          )}
        </div>
      ) : (
        // Takes focus when the answer arrives. Inset outline: the section clips anything outside its edge.
        <div ref={resultsRef} tabIndex={-1} className="focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-text">
          {results && results.length > 0 ? (
            <>
              <ol>
                {results.map((suggestion, index) => (
                  <Rewrite key={index} suggestion={suggestion} number={index + 1} />
                ))}
              </ol>
              <p className="px-6 py-3 text-sm text-muted">Keep a rewrite only if it is true for you.</p>
            </>
          ) : (
            <p className="px-6 py-4 text-muted">No bullet could honestly include those skills.</p>
          )}
          <div className="border-t border-border px-6 py-3">
            <Button variant="quiet" onClick={askAgain}>
              Suggest again
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
