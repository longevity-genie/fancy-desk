import { describe, expect, test } from "bun:test";
import { HOME, parseHash, type Route, toHash } from "./route";

describe("parseHash and toHash", () => {
  test("every route round-trips through its hash", () => {
    const routes: Route[] = [
      HOME,
      { ...HOME, view: "seats" },
      { ...HOME, view: "health" },
      { ...HOME, project: "mitoage" },
      { ...HOME, seat: "secretary" },
      { ...HOME, project: "mitoage", seat: "lead", sev: 3 },
      { ...HOME, sev: 1, label: "tag:production" },
      { ...HOME, project: "a/b c", seat: "x y", sev: 4, label: "seat:lead" },
      { ...HOME, project: "r", seat: "s&t=u", label: "?#&" },
    ];
    for (const r of routes) expect(parseHash(toHash(r))).toEqual(r);
  });

  test("links from before the filters and views parse as they always did", () => {
    expect(parseHash("#/")).toEqual(HOME);
    expect(parseHash("#/p/mitoage")).toEqual({ ...HOME, project: "mitoage" });
    expect(parseHash("#/p/mitoage?seat=lead")).toEqual({ ...HOME, project: "mitoage", seat: "lead" });
    expect(parseHash("#/p/a%2Fb?seat=x%20y")).toEqual({ ...HOME, project: "a/b", seat: "x y" });
  });

  test("a view is a view, never a project", () => {
    expect(parseHash("#/seats")).toEqual({ ...HOME, view: "seats" });
    expect(parseHash("#/health")).toEqual({ ...HOME, view: "health" });
    expect(parseHash("#/p/seats")).toEqual({ ...HOME, project: "seats" });
  });

  test("an empty, foreign or malformed hash is home, never a crash", () => {
    for (const h of ["", "#", "#/nonsense", "#/p/", "#foo?seat=x"]) expect(parseHash(h)).toEqual(HOME);
  });

  test("a severity outside 1-4 reads as no filter", () => {
    for (const bad of ["0", "5", "12", "x", ""]) {
      expect(parseHash(`#/?sev=${bad}`).sev).toBeNull();
    }
    expect(parseHash("#/?sev=2").sev).toBe(2);
  });
});
