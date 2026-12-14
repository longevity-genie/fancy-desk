/**
 * Where each page's data came from, said at its foot (the rewrite specification's B7 and its footer, §7): one entry per
 * source the page shows, its origin, the time it was read and its age, and whether it is whole. Unknown is said as
 * unknown, never left blank. This page reads the desk itself, live from GitHub with the viewer's own token, so a
 * source's time is the time this page read it: there is no producer behind it to be older.
 */

/** Whole; whole but for something the reading could not tell (said in `why`); or not read at all. */
export type SourceState = "Current" | "Partial" | "Unknown";

export interface SourceEntry {
  name: string;
  /** where it was read from, in words */
  from: string;
  /** when it was read (ISO-8601 UTC); null when it never was */
  at: string | null;
  state: SourceState;
  /** why it is Partial or Unknown; null when Current */
  why: string | null;
}

/**
 * How long ago AT was, as spoken: "moments", "a minute", "5 minutes", "an hour", "3 hours", "a day", "4 days", then
 * weeks from 14 days. A missing, unreadable or future time is "age unknown", never "moments".
 */
export function spokenAge(at: string | null, now: number): string {
  if (at === null) return "age unknown";
  const t = Date.parse(at);
  if (Number.isNaN(t) || t > now + 60_000) return "age unknown";
  const s = Math.max(0, Math.floor((now - t) / 1000));
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  const d = Math.floor(h / 24);
  if (m < 1) return "moments";
  if (m === 1) return "a minute";
  if (h < 1) return `${m} minutes`;
  if (h === 1) return "an hour";
  if (d < 1) return `${h} hours`;
  if (d === 1) return "a day";
  if (d < 14) return `${d} days`;
  return `${Math.floor(d / 7)} weeks`;
}

/**
 * The desk's entry: the kit's reading of the desk's open issues. Unknown when the reading could not be made; Partial
 * when it was, but the desk's time zone or quiet hours could not be read, so the days of Deadlines and Needs you are
 * the calendar's rather than the person's.
 */
export function deskEntry(r: {
  desk: string;
  login: string;
  at: string;
  unknown: string | null;
  tz: string | null;
  quietUnknown: string | null;
}): SourceEntry {
  const from = `GitHub, ${r.desk}, read as ${r.login}`;
  if (r.unknown !== null) return { name: "Desk", from, at: r.at, state: "Unknown", why: r.unknown };
  if (r.tz === null) return { name: "Desk", from, at: r.at, state: "Partial", why: "the desk's time zone is missing or unreadable" };
  if (r.quietUnknown) return { name: "Desk", from, at: r.at, state: "Partial", why: r.quietUnknown };
  return { name: "Desk", from, at: r.at, state: "Current", why: null };
}

/**
 * A source read on demand (the closed questions, the statistics): null while it is being read (nothing to say yet),
 * Unknown with the failure's words when the read failed or answered unknown, else Current.
 */
export function readEntry(
  name: string,
  from: string,
  r: { loading: boolean; error: unknown; at: string | null; unknown: string | null },
): SourceEntry | null {
  if (r.loading) return null;
  if (r.error !== undefined && r.error !== null) {
    const why = r.error instanceof Error ? r.error.message : String(r.error);
    return { name, from, at: null, state: "Unknown", why };
  }
  if (r.unknown !== null) return { name, from, at: r.at, state: "Unknown", why: r.unknown };
  return { name, from, at: r.at, state: r.at === null ? "Unknown" : "Current", why: r.at === null ? "not read yet" : null };
}
