import { describe, expect, test } from "bun:test";
import { HOME, parseHash, type Route, toHash } from "./route";

describe("parseHash and toHash", () => {
  test("every route round-trips through its hash", () => {
    const routes: Route[] = [
      HOME,
      { ...HOME, view: "seats" },
      { ...HOME, view: "health" },
      { ...HOME, view: "research" },
      { ...HOME, project: "mitoage" },
      { ...HOME, seat: "secretary" },
      { ...HOME, project: "mitoage", seat: "lead", sev: 3 },
      { ...HOME, sev: 1, label: "tag:production" },
      { ...HOME, project: "a/b c", seat: "x y", sev: 4, label: "seat:lead" },
      { ...HOME, project: "r", seat: "s&t=u", label: "?#&" },
      { ...HOME, tab: "deadlines" },
      { ...HOME, tab: "blocking", project: "mitoage" },
      { ...HOME, tab: "moves", project: "a/b c", seat: "lead", sev: 2 },
      { ...HOME, tab: "all", label: "tag:idea" },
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
    for (const h of ["", "#", "#/nonsense", "#/p/", "#foo?seat=x", "#/t/", "#/t/bogus", "#/t/blocking/p/"]) expect(parseHash(h)).toEqual(HOME);
  });

  test("a severity outside 1-4 reads as no filter", () => {
    for (const bad of ["0", "5", "12", "x", ""]) {
      expect(parseHash(`#/?sev=${bad}`).sev).toBeNull();
    }
    expect(parseHash("#/?sev=2").sev).toBe(2);
  });
});

describe("the question pages", () => {
  test("a tab parses, with its project and filters; a page name is never a project", () => {
    expect(parseHash("#/t/conflicts")).toEqual({ ...HOME, tab: "conflicts" });
    expect(parseHash("#/t/open/p/mitoage?seat=lead")).toEqual({ ...HOME, tab: "open", project: "mitoage", seat: "lead" });
    expect(parseHash("#/p/blocking")).toEqual({ ...HOME, project: "blocking" });
    expect(toHash({ ...HOME, tab: "blocking", project: "x" })).toBe("#/t/blocking/p/x");
  });

  test("an old project link is that project's home", () => {
    expect(parseHash("#/p/mitoage")).toEqual({ ...HOME, project: "mitoage", tab: null });
  });
});

describe("Epics and Closed", () => {
  test("an epic and a kind round-trip on Epics, and only there", () => {
    const routes: Route[] = [
      { ...HOME, tab: "epics" },
      { ...HOME, tab: "epics", epic: 40 },
      { ...HOME, tab: "epics", epic: 40, kind: "retro", project: "alpha" },
      { ...HOME, tab: "epics", kind: "build" },
      { ...HOME, tab: "closed", project: "alpha" },
    ];
    for (const r of routes) expect(parseHash(toHash(r))).toEqual(r);
    expect(parseHash("#/t/epics/40")).toEqual({ ...HOME, tab: "epics", epic: 40 });
    expect(parseHash("#/t/blocking/40")).toEqual(HOME);
    expect(parseHash("#/t/open?kind=retro")).toEqual({ ...HOME, tab: "open" });
    expect(toHash({ ...HOME, tab: "open", epic: 3, kind: "x" })).toBe("#/t/open");
  });

  test("a conflict round-trips on Conflicts, and only there; an epic's number never reads as a conflict's", () => {
    const routes: Route[] = [
      { ...HOME, tab: "conflicts", conflict: 7 },
      { ...HOME, tab: "conflicts", conflict: 7, project: "beta", seat: "lead" },
      { ...HOME, tab: "epics", kind: "but-retro-dream" },
    ];
    for (const r of routes) expect(parseHash(toHash(r))).toEqual(r);
    expect(parseHash("#/t/conflicts/7")).toEqual({ ...HOME, tab: "conflicts", conflict: 7 });
    expect(parseHash("#/t/epics/7").conflict).toBeNull();
    expect(toHash({ ...HOME, tab: "open", conflict: 7 })).toBe("#/t/open");
  });
});
