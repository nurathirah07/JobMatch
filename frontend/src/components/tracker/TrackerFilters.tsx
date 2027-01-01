"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from "react";

import { Button } from "@/components/ui/Button";
import { SelectField } from "@/components/ui/SelectField";
import { TextField } from "@/components/ui/TextField";
import { STAGE_LABELS, STAGES } from "@/lib/stages";
import type { ApplicationFilters, Stage } from "@/lib/types";

/** Company waits this long after typing stops before the board reloads (M4 plan U14). */
export const COMPANY_DELAY_MS = 300;

type Name = keyof ApplicationFilters;
type Values = Record<Name, string>;
export type FilterErrors = Partial<Record<Name, string>>;

const EMPTY: Values = { company: "", stage: "", from: "", to: "" };
const STAGE_OPTIONS = [{ value: "", label: "All stages" }, ...STAGES.map((stage) => ({ value: stage, label: STAGE_LABELS[stage] }))];

/** Only the filters that are set, with the company trimmed. */
function toFilters(values: Values): ApplicationFilters {
  const filters: ApplicationFilters = {};
  const company = values.company.trim();
  if (company) filters.company = company;
  if (values.stage) filters.stage = values.stage as Stage;
  if (values.from) filters.from = values.from;
  if (values.to) filters.to = values.to;
  return filters;
}

export function TrackerFilters({ onChange, errors }: { onChange: (filters: ApplicationFilters) => void; errors: FilterErrors }) {
  const [values, setValues] = useState<Values>(EMPTY);
  const formRef = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  function update(event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) {
    const name = event.target.name as Name;
    const next = { ...values, [name]: event.target.value };
    setValues(next);
    clearTimeout(timer.current);
    if (name === "company") timer.current = setTimeout(() => onChange(toFilters(next)), COMPANY_DELAY_MS);
    else onChange(toFilters(next));
  }

  function applyNow() {
    clearTimeout(timer.current);
    onChange(toFilters(values));
  }

  // A form with several text fields and no submit button never submits on Enter, so Company handles it.
  function onCompanyKeyDown(event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    applyNow();
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    applyNow();
  }

  function clear() {
    clearTimeout(timer.current);
    setValues(EMPTY);
    onChange({});
    // The button goes away with the filters, so focus moves to the first filter.
    formRef.current?.querySelector<HTMLInputElement>('[name="company"]')?.focus();
  }

  const anySet = Object.values(values).some(Boolean);

  return (
    <form
      ref={formRef}
      role="search"
      aria-label="Filter applications"
      noValidate
      onSubmit={onSubmit}
      className="flex flex-col gap-4 rounded-card border border-border bg-surface p-4"
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <TextField
          label="Company"
          name="company"
          type="search"
          maxLength={200}
          value={values.company}
          onChange={update}
          onKeyDown={onCompanyKeyDown}
          error={errors.company}
        />
        <SelectField label="Stage" name="stage" value={values.stage} onChange={update} error={errors.stage} options={STAGE_OPTIONS} />
        <TextField label="Applied from" name="from" type="date" value={values.from} onChange={update} error={errors.from} />
        <TextField label="Applied to" name="to" type="date" value={values.to} onChange={update} error={errors.to} />
      </div>
      {anySet && (
        <Button type="button" variant="quiet" onClick={clear} className="self-start">
          Clear filters
        </Button>
      )}
    </form>
  );
}
