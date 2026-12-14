/**
 * New and Changed marks (the rewrite specification's §2.14, kept in the browser): what is new or changed on the desk
 * since this viewer's last complete visit, per desk and login. The first complete visit stores what it saw and marks
 * nothing; after that a question missing from the stored map is New, and one whose fingerprint differs is Changed.
 * A visit whose reading was not whole (Partial or Unknown at the foot) marks and records nothing.
 */

/** What a question's fingerprint covers: its words, labels, comment count and last update; never a clock or a rank. */
export interface Visitable {
  number: number;
  title: string;
  body: string;
  labels: string[];
  comments: number;
  updated: string;
}

/** A short, stable hash of a question's fingerprint fields (FNV-1a, 32 bits, hex). Labels are sorted first. */
export function fingerprint(q: Visitable): string {
  const text = [q.title, q.body, [...q.labels].sort().join(","), String(q.comments), q.updated].join("\u0000");
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

export type Mark = "new" | "changed" | null;

/** The stored map: question number to fingerprint. */
export type Seen = Record<string, string>;

/**
 * One visit: the marks against the map stored before it (null: no visit stored yet, so nothing is marked), and the
 * map to store after it. Only a COMPLETE reading advances the map; an incomplete one marks nothing and keeps the old
 * map. A question gone from the desk leaves the map.
 */
export function visit(stored: Seen | null, questions: Visitable[], complete: boolean): { marks: Map<number, Mark>; next: Seen | null } {
  const marks = new Map<number, Mark>();
  if (!complete) return { marks, next: stored };
  const next: Seen = {};
  for (const q of questions) {
    const f = fingerprint(q);
    next[String(q.number)] = f;
    if (stored === null) continue;
    const before = stored[String(q.number)];
    if (before === undefined) marks.set(q.number, "new");
    else if (before !== f) marks.set(q.number, "changed");
  }
  return { marks, next };
}

/** The browser key a desk's and viewer's map is kept under, case-folded. */
export function seenKey(desk: string, login: string): string {
  return `fancy-desk:visits:${desk.toLowerCase()}:${login.toLowerCase()}`;
}

/** A stored map read back: null when absent or unreadable (said as no visit, never as an empty one). */
export function readSeen(raw: string | null): Seen | null {
  if (raw === null) return null;
  try {
    const v: unknown = JSON.parse(raw);
    if (typeof v !== "object" || v === null || Array.isArray(v)) return null;
    const out: Seen = {};
    for (const [k, f] of Object.entries(v)) if (typeof f === "string") out[k] = f;
    return out;
  } catch {
    return null;
  }
}
