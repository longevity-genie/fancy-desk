/**
 * The page's one address. Views: `#/` (the home: Deadlines, or Blocking when both its days are empty), `#/t/<tab>` (a
 * question page: deadlines, blocking, open, moves, conflicts, all), `#/t/<tab>/p/<project>`, `#/p/<project>` (the
 * home, of one project), `#/seats`, `#/health`; the question views take an ordinary query string for the filters
 * (`?seat=<seat>&sev=<1-4>&label=<label>`). Older links (`#/p/x?seat=y`) parse unchanged.
 */

import { type Tab, TABS } from "./views";

export interface Route {
  view: "all" | "seats" | "health";
  /** The question page; null is the home, which the page chooses (Deadlines, else Blocking). */
  tab: Tab | null;
  project: string | null;
  seat: string | null;
  /** 1 to 4, from `?sev=`; anything else in the hash reads as no filter. */
  sev: number | null;
  /** A label name, matched whole (`seat:lead`, `tag:production`, or a plain one). */
  label: string | null;
}

export const HOME: Route = { view: "all", tab: null, project: null, seat: null, sev: null, label: null };

const TAB_RE = TABS.join("|");
const HASH = new RegExp(`^#\\/(?:(seats|health)|t\\/(${TAB_RE})(?:\\/p\\/([^?/][^?]*))?|p\\/([^?]+))?(?:\\?(.*))?$`);

export function parseHash(hash: string): Route {
  const m = HASH.exec(hash);
  if (!m) return HOME;
  if (m[1]) return { ...HOME, view: m[1] as "seats" | "health" };
  const q = new URLSearchParams(m[5] ?? "");
  const sev = q.get("sev");
  const project = m[3] ?? m[4];
  return {
    view: "all",
    tab: (m[2] as Tab | undefined) ?? null,
    project: project ? decodeURIComponent(project) : null,
    seat: q.get("seat"),
    sev: sev !== null && /^[1-4]$/.test(sev) ? Number(sev) : null,
    label: q.get("label"),
  };
}

export function toHash(r: Route): string {
  if (r.view !== "all") return `#/${r.view}`;
  const q = new URLSearchParams();
  if (r.seat !== null) q.set("seat", r.seat);
  if (r.sev !== null) q.set("sev", String(r.sev));
  if (r.label !== null) q.set("label", r.label);
  const qs = q.toString();
  const p = r.project === null ? "" : `p/${encodeURIComponent(r.project)}`;
  const path = r.tab === null ? `#/${p}` : `#/t/${r.tab}${p ? `/${p}` : ""}`;
  return path + (qs === "" ? "" : `?${qs}`);
}
