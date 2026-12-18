/**
 * The date a request asks to see people at: today when it does not say,
 * null when what it says is not a date.
 */
export function asOfDate(value: string | null): Date | null {
  if (value === null) return new Date();
  const date = new Date(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(date.getTime())
    ? date
    : null;
}
