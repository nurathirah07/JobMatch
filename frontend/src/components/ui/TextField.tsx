import { useId, type InputHTMLAttributes, type TextareaHTMLAttributes } from "react";

type FieldText = { label: string; error?: string; hint?: string };

export type TextFieldProps =
  | (FieldText & InputHTMLAttributes<HTMLInputElement> & { multiline?: false })
  | (FieldText & TextareaHTMLAttributes<HTMLTextAreaElement> & { multiline: true });

/** Border, colour and focus styles shared by text inputs, text areas and selects. */
export const CONTROL_CLASS =
  "w-full rounded-control border border-dash bg-surface px-3 text-base text-text transition-colors duration-150 ease-out-soft placeholder:text-muted hover:border-muted focus-visible:border-text focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-text aria-invalid:border-danger disabled:cursor-not-allowed disabled:opacity-60";

export function TextField({ label, error, hint, id, className = "", multiline, ...rest }: TextFieldProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;
  const describedBy = [hint && !error ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined;
  const control = { id: inputId, "aria-invalid": error ? true : undefined, "aria-describedby": describedBy };

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={inputId} className="text-sm font-semibold text-text">
        {label}
      </label>
      {multiline ? (
        <textarea
          {...control}
          className={`${CONTROL_CLASS} py-2 ${className}`}
          {...(rest as TextareaHTMLAttributes<HTMLTextAreaElement>)}
        />
      ) : (
        <input
          {...control}
          className={`min-h-11 ${CONTROL_CLASS} ${className}`}
          {...(rest as InputHTMLAttributes<HTMLInputElement>)}
        />
      )}
      {hint && !error && (
        <p id={hintId} className="text-sm text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
