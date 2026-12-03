/**
 * The page's one address. Views: `#/` (every question), `#/seats`, `#/health`, `#/p/<project>`;
 * the question views take an ordinary query string for the filters (`?seat=<seat>&sev=<1-4>&label=<label>`).
 * Older links (`#/p/x?seat=y`) parse unchanged.
 */

export interface Route {
  view: "all" | "seats" | "health";
  project: string | null;
  seat: string | null;
  /** 1 to 4, from `?sev=`; anything else in the hash reads as no filter. */
  sev: number | null;
  /** A label name, matched whole (`seat:lead`, `tag:production`, or a plain one). */
  label: string | null;
}

export const HOME: Route = { view: "all", project: null, seat: null, sev: null, label: null };

export function parseHash(hash: string): Route {
  const m = /^#\/(?:(seats|health)|p\/([^?]+))?(?:\?(.*))?$/.exec(hash);
  if (!m) return HOME;
  if (m[1]) return { ...HOME, view: m[1] as "seats" | "health" };
  const q = new URLSearchParams(m[3] ?? "");
  const sev = q.get("sev");
  return {
    view: "all",
    project: m[2] ? decodeURIComponent(m[2]) : null,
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
  return (r.project === null ? "#/" : `#/p/${encodeURIComponent(r.project)}`) + (qs === "" ? "" : `?${qs}`);
}
