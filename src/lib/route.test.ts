import { describe, expect, test } from "bun:test";
import { HOME, parseHash, type Route, toHash } from "./route";

describe("parseHash and toHash", () => {
  test("every route round-trips through its hash", () => {
    const routes: Route[] = [
      HOME,
      { project: "mitoage", seat: null, sev: null, label: null },
      { project: null, seat: "secretary", sev: null, label: null },
      { project: "mitoage", seat: "lead", sev: 3, label: null },
      { project: null, seat: null, sev: 1, label: "tag:production" },
      { project: "a/b c", seat: "x y", sev: 4, label: "seat:lead" },
      { project: "r", seat: "s&t=u", sev: null, label: "?#&" },
    ];
    for (const r of routes) expect(parseHash(toHash(r))).toEqual(r);
  });

  test("links from before the filters parse as they always did", () => {
    expect(parseHash("#/")).toEqual(HOME);
    expect(parseHash("#/p/mitoage")).toEqual({ project: "mitoage", seat: null, sev: null, label: null });
    expect(parseHash("#/p/mitoage?seat=lead")).toEqual({ project: "mitoage", seat: "lead", sev: null, label: null });
    expect(parseHash("#/p/a%2Fb?seat=x%20y")).toEqual({ project: "a/b", seat: "x y", sev: null, label: null });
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
