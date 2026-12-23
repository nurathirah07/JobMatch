import { useId, type ReactNode, type Ref, type SelectHTMLAttributes } from "react";

import { CONTROL_CLASS, FIELD_ERROR_CLASS, FIELD_LABEL_CLASS } from "./TextField";

export type SelectFieldProps = SelectHTMLAttributes<HTMLSelectElement> & {
  label: ReactNode;
  ref?: Ref<HTMLSelectElement>;
  error?: string;
  options: { value: string; label: string }[];
};

/** A native select with the same label, error and border styles as TextField. */
export function SelectField({ label, error, options, id, className = "", ...rest }: SelectFieldProps) {
  const generatedId = useId();
  const selectId = id ?? generatedId;
  const errorId = `${selectId}-error`;

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={selectId} className={FIELD_LABEL_CLASS}>
        {label}
      </label>
      <select
        id={selectId}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className={`min-h-11 ${CONTROL_CLASS} ${className}`}
        {...rest}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {error && (
        <p id={errorId} className={FIELD_ERROR_CLASS}>
          {error}
        </p>
      )}
    </div>
  );
}
