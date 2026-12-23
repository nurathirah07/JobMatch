/** A route's [id] as a number, or null when it is not a whole positive number. */
export function parseId(raw: string | undefined): number | null {
  return raw && /^\d+$/.test(raw) ? Number(raw) : null;
}
