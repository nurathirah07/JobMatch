import { ApiError } from "./api";

/** Move focus to the first field, in form order, that has an error. */
export function focusFirstInvalid(form: HTMLFormElement | null, order: readonly string[], errors: Record<string, string | undefined>) {
  const first = order.find((name) => errors[name]);
  if (first) form?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
}

/** Field errors from a server response, with server field names renamed to the form's. */
export function serverFieldErrors(error: unknown, rename: Record<string, string> = {}): Record<string, string> {
  if (!(error instanceof ApiError)) return {};
  return Object.fromEntries(Object.entries(error.fieldErrors).map(([field, message]) => [rename[field] ?? field, message]));
}

export function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : "Something went wrong. Please try again.";
}
