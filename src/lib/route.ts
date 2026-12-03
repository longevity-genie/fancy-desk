/**
 * The page's one address: `#/` or `#/p/<project>`, then an ordinary query string for the filters
 * (`?seat=<seat>&sev=<1-4>&label=<label>`). Older links (`#/p/x?seat=y`) parse unchanged.
 */

export interface Route {
  project: string | null;
  seat: string | null;
  /** 1 to 4, from `?sev=`; anything else in the hash reads as no filter. */
  sev: number | null;
  /** A label name, matched whole (`seat:lead`, `tag:production`, or a plain one). */
  label: string | null;
}

export const HOME: Route = { project: null, seat: null, sev: null, label: null };

export function parseHash(hash: string): Route {
  const m = /^#\/(?:p\/([^?]+))?(?:\?(.*))?$/.exec(hash);
  if (!m) return HOME;
  const q = new URLSearchParams(m[2] ?? "");
  const sev = q.get("sev");
  return {
    project: m[1] ? decodeURIComponent(m[1]) : null,
    seat: q.get("seat"),
    sev: sev !== null && /^[1-4]$/.test(sev) ? Number(sev) : null,
    label: q.get("label"),
  };
}

export function toHash(r: Route): string {
  const q = new URLSearchParams();
  if (r.seat !== null) q.set("seat", r.seat);
  if (r.sev !== null) q.set("sev", String(r.sev));
  if (r.label !== null) q.set("label", r.label);
  const qs = q.toString();
  return (r.project === null ? "#/" : `#/p/${encodeURIComponent(r.project)}`) + (qs === "" ? "" : `?${qs}`);
}
