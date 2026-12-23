/** Missing skills as `+` lines in a diff block, with the honesty note (DESIGN.md, Diff blocks). */
export function MissingSkillsDiff({ missing }: { missing: string[] }) {
  if (missing.length === 0) return null;

  return (
    <section aria-labelledby="missing-skills-heading" className="overflow-hidden rounded-card border border-border bg-surface">
      <div className="flex items-baseline justify-between gap-4 border-b border-border px-6 py-4">
        <h2 id="missing-skills-heading" className="text-xl font-semibold">
          Missing skills
        </h2>
        <p className="font-mono text-diff text-add-text tabular-nums">
          <span aria-hidden="true">+{missing.length}</span>
          <span className="sr-only">
            {missing.length} {missing.length === 1 ? "skill" : "skills"} to add
          </span>
        </p>
      </div>
      <ol className="py-2 font-mono text-diff">
        {missing.map((skill, index) => (
          <li key={skill} className="flex bg-add-bg text-add-text">
            <span aria-hidden="true" className="w-12 flex-none pr-3 text-right text-muted tabular-nums">
              {index + 1}
            </span>
            <span aria-hidden="true" className="w-5 flex-none">
              +
            </span>
            <span className="min-w-0 flex-1 pr-6 wrap-break-word">{skill}</span>
          </li>
        ))}
      </ol>
      <p className="border-t border-border px-6 py-3 text-sm text-muted">Keep a green line only if you have used that skill.</p>
    </section>
  );
}
