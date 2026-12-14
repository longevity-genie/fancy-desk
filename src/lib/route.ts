/**
 * The page's one address. Views: `#/` (the home: Deadlines, or Blocking when both its days are empty), `#/t/<tab>` (a
 * question page: deadlines, blocking, open, moves, conflicts, epics, closed, all), `#/t/<tab>/p/<project>`, `#/p/<project>` (the
 * home, of one project), `#/seats`, `#/health`, `#/research`; the question views take an ordinary query string for the filters
 * (`?seat=<seat>&sev=<1-4>&label=<label>`); Epics also takes an epic, `#/t/epics/<n>`, and a kind,
 * `?kind=retro`, or `?kind=but-retro-dream` for every kind but those two; Conflicts takes a conflict, `#/t/conflicts/<n>`. Older links (`#/p/x?seat=y`) parse unchanged.
 */

import { type Tab, TABS } from "./views";

export interface Route {
  view: "all" | "seats" | "health" | "research";
  /** The question page; null is the home, which the page chooses (Deadlines, else Blocking). */
  tab: Tab | null;
  project: string | null;
  seat: string | null;
  /** 1 to 4, from `?sev=`; anything else in the hash reads as no filter. */
  sev: number | null;
  /** A label name, matched whole (`seat:lead`, `tag:production`, or a plain one). */
  label: string | null;
  /** On Epics: the epic open in the page (`#/t/epics/<n>`), and the kind chosen (`?kind=`), null for All. */
  epic: number | null;
  kind: string | null;
  /** On Conflicts: the conflict open in the page (`#/t/conflicts/<n>`), null for the first. */
  conflict: number | null;
}

export const HOME: Route = { view: "all", tab: null, project: null, seat: null, sev: null, label: null, epic: null, kind: null, conflict: null };

const TAB_RE = TABS.join("|");
const HASH = new RegExp(`^#\\/(?:(seats|health|research)|t\\/(${TAB_RE})(?:\\/([1-9]\\d*))?(?:\\/p\\/([^?/][^?]*))?|p\\/([^?]+))?(?:\\?(.*))?$`);

export function parseHash(hash: string): Route {
  const m = HASH.exec(hash);
  if (!m) return HOME;
  if (m[1]) return { ...HOME, view: m[1] as "seats" | "health" | "research" };
  const q = new URLSearchParams(m[6] ?? "");
  const sev = q.get("sev");
  const project = m[4] ?? m[5];
  const tab = (m[2] as Tab | undefined) ?? null;
  // a number belongs to Epics (an epic) and Conflicts (a conflict) alone; on any other tab the address is malformed
  if (m[3] && tab !== "epics" && tab !== "conflicts") return HOME;
  return {
    view: "all",
    tab,
    project: project ? decodeURIComponent(project) : null,
    seat: q.get("seat"),
    sev: sev !== null && /^[1-4]$/.test(sev) ? Number(sev) : null,
    label: q.get("label"),
    epic: m[3] && tab === "epics" ? Number(m[3]) : null,
    kind: tab === "epics" ? q.get("kind") : null,
    conflict: m[3] && tab === "conflicts" ? Number(m[3]) : null,
  };
}

export function toHash(r: Route): string {
  if (r.view !== "all") return `#/${r.view}`;
  const q = new URLSearchParams();
  if (r.seat !== null) q.set("seat", r.seat);
  if (r.sev !== null) q.set("sev", String(r.sev));
  if (r.label !== null) q.set("label", r.label);
  if (r.tab === "epics" && r.kind !== null) q.set("kind", r.kind);
  const qs = q.toString();
  const p = r.project === null ? "" : `p/${encodeURIComponent(r.project)}`;
  const epic = r.tab === "epics" && r.epic !== null ? `/${r.epic}` : r.tab === "conflicts" && r.conflict !== null ? `/${r.conflict}` : "";
  const path = r.tab === null ? `#/${p}` : `#/t/${r.tab}${epic}${p ? `/${p}` : ""}`;
  return path + (qs === "" ? "" : `?${qs}`);
}
