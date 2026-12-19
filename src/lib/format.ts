const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/** "1h 30m · 40g", or null when there is no estimate at all. */
export function formatEstimate(minutes: number | null, grams: number | null): string | null {
  const parts: string[] = [];
  if (minutes !== null) parts.push(formatDuration(minutes));
  if (grams !== null) parts.push(`${grams}g`);
  return parts.length ? parts.join(" · ") : null;
}

/** "2026-12-25" -> "Dec 25". Parsed by hand so the timezone cannot shift the day. */
export function formatNeedBy(date: string): string {
  const [, m, d] = date.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}`;
}

/** Local calendar date as YYYY-MM-DD. */
export function localDateString(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export type InstantFormat = "datetime" | "datetime-long" | "date";

const INSTANT_OPTIONS: Record<InstantFormat, Intl.DateTimeFormatOptions> = {
  datetime: { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" },
  "datetime-long": { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" },
  date: { month: "short", day: "numeric", year: "numeric" },
};

/** A moment in time, e.g. "Dec 18, 5:30 PM". Without `timeZone` it uses the runtime's own zone. */
export function formatInstant(iso: string | Date, format: InstantFormat, timeZone?: string): string {
  return new Date(iso).toLocaleString("en-US", { ...INSTANT_OPTIONS[format], timeZone });
}

export const formatDateTime = (iso: string, timeZone?: string): string => formatInstant(iso, "datetime", timeZone);

/** "0 B", "12 KB", "3.4 MB", "1.2 GB". */
export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(1)} GB`;
}
