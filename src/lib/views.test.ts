/**
 * The question pages' logic against the conformance fixture: the kit's own document for it (conformance/expected.json)
 * and the fixture's issues as the forge serves them. Expected values are computed from those at run time.
 */

import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeFixture } from "../../conformance/fixture";
import type { IssueNode } from "./kit/forge";
import {
  BUT_RETRO_DREAM,
  deadlineDays,
  doneRefusal,
  dueDay,
  closedRepos,
  EPIC_KINDS_ALWAYS,
  epicCount,
  epicKindName,
  epicKinds,
  epicNumber,
  epicsForNumber,
  epicsShown,
  hueOf,
  isClosedQuestion,
  type KitEpic,
  localDate,
  moveCutoff,
  needsYou,
  nextDay,
  tabOf,
  type KitQuestion,
  whenLocal,
} from "./views";

const here = new URL(".", import.meta.url).pathname;
const doc = (JSON.parse(readFileSync(join(here, "..", "..", "conformance", "expected.json"), "utf8")) as {
  doc: {
    desk: { owner: string; timezone: string; waking_day: string };
    questions: (KitQuestion & { move: string | null; due: string; epic: number | null; repo: string | null })[];
    epics: KitEpic[];
  };
}).doc;
const tz = doc.desk.timezone;
const qs = doc.questions;

describe("tabOf", () => {
  test("every question is on exactly one tab, by the kit's bucket and category", () => {
    const tabs = qs.map((q) => tabOf(q));
    expect(tabs.length).toBe(qs.length);
    for (const [i, q] of qs.entries()) {
      const t = tabs[i];
      if (q.bucket === "conflict") expect(t).toBe("conflicts");
      else if (q.bucket === "your move") expect(t).toBe("moves");
      else if (q.move_done != null && q.bucket === "settling") expect(t).toBe("moves");
      else expect(t).toBe(q.category === "blocking" ? "blocking" : "open");
    }
    // the fixture has each tab populated, so the split is exercised, not vacuous
    expect(new Set(tabs)).toEqual(new Set(["blocking", "open", "moves", "conflicts"]));
  });

  test("Blocking holds exactly the blocking questions that are neither a conflict nor a move", () => {
    const blocking = qs.filter((q) => tabOf(q) === "blocking").map((q) => q.number);
    const want = qs
      .filter((q) => q.category === "blocking" && q.bucket !== "conflict" && q.bucket !== "your move")
      .map((q) => q.number);
    expect(blocking).toEqual(want);
  });
});

describe("the Deadlines page", () => {
  const days = deadlineDays(qs, doc.desk.waking_day, tz);

  test("each listed question waits on the person, appears once, and falls today or tomorrow", () => {
    const listed = [...days.today, ...days.tomorrow];
    expect(new Set(listed.map((q) => q.number)).size).toBe(listed.length);
    for (const q of listed) expect(q.bucket).toBe("waiting");
    for (const q of days.today) expect(dueDay(q, tz)! <= doc.desk.waking_day).toBe(true);
    for (const q of days.tomorrow) expect(dueDay(q, tz)).toBe(nextDay(doc.desk.waking_day));
    // and every waiting question due by tomorrow is listed
    const want = qs
      .filter((q) => q.bucket === "waiting" && q.default_at && dueDay(q, tz)! <= nextDay(doc.desk.waking_day))
      .map((q) => q.number)
      .sort((a, b) => a - b);
    expect(listed.map((q) => q.number).sort((a, b) => a - b)).toEqual(want);
    expect(days.tomorrow.length).toBeGreaterThan(0);
    expect(days.today.length).toBeGreaterThan(0);
  });

  test("the earliest default first, and a passed day is today's, marked overdue", () => {
    const at = days.today.map((q) => Date.parse(q.default_at!));
    expect(at).toEqual([...at].sort((a, b) => a - b));
    for (const q of days.today) expect(days.overdue.has(q.number)).toBe(dueDay(q, tz)! < doc.desk.waking_day);
  });

  test("a default in the quiet hours falls on the evening before: the kit's answer_day, not the default's own date", () => {
    const quiet = qs.find((q) => q.answer_day && q.default_at && q.answer_day !== localDate(q.default_at, tz));
    expect(quiet).toBeDefined();
    expect(dueDay(quiet!, tz)).toBe(quiet!.answer_day);
  });

  test("without answer_day, the default's local date in the desk's zone, not UTC's", () => {
    const q: KitQuestion = { number: 1, bucket: "waiting", category: "free", default_at: "2026-11-20T23:30:00+00:00", answer_day: null, deadline: null, move_done: null };
    expect(dueDay(q, "Europe/Berlin")).toBe("2026-11-21");
    expect(dueDay(q, "America/New_York")).toBe("2026-11-20");
    const d = deadlineDays([q], "2026-11-20", "Europe/Berlin");
    expect(d.tomorrow.map((x) => x.number)).toEqual([1]);
    expect(deadlineDays([q], "2026-11-20", "America/New_York").today.map((x) => x.number)).toEqual([1]);
  });

  test("today's own default is today's, not overdue; a question not waiting on the person is never listed", () => {
    const q = (number: number, bucket: string, default_at: string): KitQuestion => ({
      number, bucket, category: "free", default_at, answer_day: null, deadline: null, move_done: null,
    });
    const d = deadlineDays(
      [
        q(1, "waiting", "2026-11-20T15:00:00Z"),
        q(2, "waiting", "2026-11-19T15:00:00Z"),
        q(3, "with its asker", "2026-11-20T16:00:00Z"),
        q(4, "notice", "2026-11-21T10:00:00Z"),
      ],
      "2026-11-20",
      "Europe/Berlin",
    );
    expect(d.today.map((x) => x.number)).toEqual([2, 1]);
    expect([...d.overdue]).toEqual([2]);
    expect(d.tomorrow).toEqual([]);
  });

  test("nothing waiting is two empty days, never an error", () => {
    const d = deadlineDays([], "2026-11-20", tz);
    expect([d.today.length, d.tomorrow.length]).toEqual([0, 0]);
  });

  test("dates and times in the desk's zone", () => {
    expect(nextDay("2026-12-31")).toBe("2027-01-01");
    expect(localDate("2026-11-21T23:30:00Z", "Europe/Berlin")).toBe("2026-11-22");
    expect(whenLocal("2026-11-21T21:00:00Z", "Europe/Berlin")).toBe("Sat 21 Nov, 22:00");
  });
});

describe("Mark as done's guard", () => {
  const tmp = mkdtempSync(join(tmpdir(), "fancy-desk-views-"));
  afterAll(() => rmSync(tmp, { recursive: true, force: true }));
  const { gh } = writeFixture(tmp);
  const open = (JSON.parse(readFileSync(join(gh, "graphql.json"), "utf8")) as {
    data: { repository: { issues: { nodes: IssueNode[] } } };
  }).data.repository.issues.nodes.map((n) => ({ ...n, state: n.state || "OPEN" }));
  const node = (n: number) => open.find((x) => x.number === n);

  test("allowed exactly where the kit says a move stands, and as it was shown", () => {
    let moves = 0;
    for (const q of qs) {
      const why = doneRefusal(node(q.number), doc.desk.owner, "desk-o/secretary", q.move ?? "(no move shown)");
      expect(why === null).toBe(q.move !== null);
      if (q.move !== null) moves++;
    }
    expect(moves).toBeGreaterThan(0);
  });

  test("a move changed since it was shown, a closed question and a withdrawn one are refused, each saying why", () => {
    const standing = qs.find((q) => q.move !== null)!;
    expect(doneRefusal(node(standing.number), doc.desk.owner, null, "another step")).toMatch(/changed/);
    expect(doneRefusal(undefined, doc.desk.owner, null, standing.move!)).toMatch(/no longer open/);
    const withdrawn = qs.find((q) => q.bucket === "withdrawn")!;
    expect(doneRefusal(node(withdrawn.number), doc.desk.owner, null, "x")).toMatch(/withdrew/);
    const ended = qs.find((q) => q.move_done != null)!;
    expect(doneRefusal(node(ended.number), doc.desk.owner, "desk-o/secretary", "x")).toMatch(/ended/);
  });
});

describe("hueOf", () => {
  test("one person, one colour on every load; case does not change it", () => {
    expect(hueOf("alice")).toBe(hueOf("Alice"));
    expect(hueOf("alice")).not.toBe(hueOf("bob"));
    expect(hueOf("x")).toBeGreaterThanOrEqual(0);
    expect(hueOf("x")).toBeLessThan(360);
  });
});

describe("the Epics page", () => {
  const epics = doc.epics;

  test("retro, dream, interview and build plans first, even at zero, then every other kind the data carries, alphabetically", () => {
    const kinds = epicKinds(epics);
    expect(kinds.slice(0, EPIC_KINDS_ALWAYS.length)).toEqual([...EPIC_KINDS_ALWAYS]);
    expect(new Set(kinds)).toEqual(new Set([...epics.map((e) => e.kind), ...EPIC_KINDS_ALWAYS]));
    expect(kinds.length).toBe(new Set(kinds).size);
    expect(epicKinds([])).toEqual([...EPIC_KINDS_ALWAYS]);
    // a kind the kit does not always offer goes after them, in alphabetical order, whatever order the data has
    expect(epicKinds([{ kind: "zeta" }, { kind: "alpha" }, { kind: "retro" }])).toEqual([...EPIC_KINDS_ALWAYS, "alpha", "zeta"]);
    expect(epicKindName("build")).toBe("build plans");
    for (const k of kinds.filter((k) => k !== "build")) expect(epicKindName(k)).toBe(k);
  });

  test("the number field: a number with or without #, empty is no filter, anything else matches nothing", () => {
    expect(epicNumber("")).toBeNull();
    expect(epicNumber("  ")).toBeNull();
    expect(epicNumber("#")).toBeNull();
    expect(epicNumber("40")).toBe(40);
    expect(epicNumber(" #40 ")).toBe(40);
    expect(epicNumber("4o")).toBeUndefined();
    expect(epicNumber("##40")).toBeUndefined();
    expect(epicNumber("-3")).toBeUndefined();
  });

  test("a number keeps its epic, a question's parent epic, or the epics listing it; the parent wins over a listing", () => {
    const parentOf = (n: number) => qs.find((q) => q.number === n)?.epic ?? null;
    expect(epicsForNumber(epics, null, parentOf)).toEqual(epics);
    expect(epicsForNumber(epics, undefined, parentOf)).toEqual([]);
    for (const e of epics) expect(epicsForNumber(epics, e.number, parentOf)).toEqual([e]);
    const withParent = qs.filter((q) => q.epic !== null);
    expect(withParent.length).toBeGreaterThan(0);
    for (const q of withParent) expect(epicsForNumber(epics, q.number, parentOf).map((e) => e.number)).toEqual([q.epic!]);
    // a child an epic lists that names no parent of its own (a closed question): every epic listing it
    const listed = [...new Set(epics.flatMap((e) => e.children))].filter((n) => parentOf(n) === null);
    expect(listed.length).toBeGreaterThan(0);
    for (const n of listed) expect(epicsForNumber(epics, n, parentOf)).toEqual(epics.filter((e) => e.children.includes(n)));
    // a number neither an epic nor anyone's child keeps nothing
    const none = Math.max(...epics.map((e) => e.number), ...epics.flatMap((e) => e.children), ...qs.map((q) => q.number)) + 1;
    expect(epicsForNumber(epics, none, parentOf)).toEqual([]);
    // an explicit parent wins over another epic that lists the question
    const two = [
      { number: 1, children: [9] },
      { number: 2, children: [9] },
    ];
    expect(epicsForNumber(two, 9, () => 2)).toEqual([two[1]!]);
    expect(epicsForNumber(two, 9, () => null)).toEqual(two);
  });

  test("the Closed page's repositories: case-insensitive order, no gap, a chosen one kept even when absent", () => {
    const repos = qs.map((q) => q.repo);
    const list = closedRepos(repos, null);
    expect(new Set(list)).toEqual(new Set(repos.filter((r) => r !== null)));
    expect(list).toEqual([...list].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()) || a.localeCompare(b)));
    expect(closedRepos(["beta", "Alpha", null, "alpha", "beta"], null)).toEqual(["alpha", "Alpha", "beta"]);
    expect(closedRepos([], "gone")).toEqual(["gone"]);
    expect(closedRepos(repos, list[0] ?? null)).toEqual(list);
  });

  test("only open epics, of the kind and project chosen; All is every open one", () => {
    const open = epics.filter((e) => e.state === "open");
    expect(epicsShown(epics, null, null)).toEqual(open);
    for (const k of epicKinds(epics)) {
      expect(epicsShown(epics, k, null)).toEqual(open.filter((e) => e.kind === k));
    }
    for (const r of new Set(epics.map((e) => e.repo))) {
      expect(epicsShown(epics, null, r)).toEqual(open.filter((e) => e.repo === r));
    }
    expect(epicsShown(epics, null, null).some((e) => e.state === "closed")).toBe(false);
  });

  test("every kind but retros and dreams: the open ones of every other kind, and no retro or dream", () => {
    const work = epicsShown(epics, BUT_RETRO_DREAM, null);
    expect(work).toEqual(epics.filter((e) => e.state === "open" && e.kind !== "retro" && e.kind !== "dream"));
    // the fixture holds an open retro and an open epic of another kind, so the choice is exercised both ways
    expect(epicsShown(epics, null, null).some((e) => e.kind === "retro")).toBe(true);
    expect(work.length).toBeGreaterThan(0);
    // an open dream and an open retro both leave; a build stays (the fixture's dream is closed, so made up here)
    const made = ["retro", "dream", "build", "interview"].map((kind, i) => ({ kind, state: "open", repo: "alpha", n: i }));
    expect(epicsShown(made, BUT_RETRO_DREAM, null).map((e) => e.kind)).toEqual(["build", "interview"]);
  });

  test("a count the forge did not give is unknown, never zero", () => {
    for (const e of epics) {
      const said = epicCount(e);
      expect(said.startsWith(`${e.open} open of `)).toBe(true);
      expect(said.endsWith(e.total === null ? "an unknown number" : String(e.total))).toBe(true);
    }
    expect(epicCount({ open: 0, total: null })).not.toContain("0 open of 0");
  });
});

describe("the Closed page", () => {
  test("a question stays; an epic of any kind the kit reads, and an inbox submission, never do", () => {
    expect(isClosedQuestion(["repo:alpha", "seat:lead", "S2"])).toBe(true);
    expect(isClosedQuestion(["repo:alpha", "seat:lead", "inbox:pending"])).toBe(true);
    expect(isClosedQuestion([])).toBe(true);
    for (const kind of ["retro", "dream", "interview", "build"]) expect(isClosedQuestion(["repo:alpha", kind])).toBe(false);
    for (const kind of ["inbox:star", "inbox:order", "inbox:note"]) expect(isClosedQuestion([kind])).toBe(false);
    // a routed question carrying an inbox kind is misfiled, still a question (the kit lists it so)
    expect(isClosedQuestion(["repo:alpha", "seat:lead", "inbox:note"])).toBe(true);
  });
});

describe("the Needs you page", () => {
  const now = Date.parse(`${doc.desk.waking_day}T12:00:00Z`);
  const need = needsYou(qs, doc.desk.waking_day, tz, now);
  const all = [...need.today, ...need.tomorrow, ...need.other];

  test("Deadlines' decisions plus every standing move, each once, and nothing else", () => {
    const days = deadlineDays(qs, doc.desk.waking_day, tz);
    const want = new Set([...days.today, ...days.tomorrow, ...qs.filter((q) => q.bucket === "your move")].map((q) => q.number));
    expect(all.length).toBe(want.size);
    expect(new Set(all.map((e) => e.q.number))).toEqual(want);
    // the fixture has standing moves, so the move rule is exercised
    expect(qs.some((q) => q.bucket === "your move")).toBe(true);
  });

  test("a move the person marked done is not shown", () => {
    const done = qs.filter((q) => q.move_done != null).map((q) => q.number);
    expect(all.filter((e) => done.includes(e.q.number))).toEqual([]);
  });

  const mv = (number: number, default_at: string | null, deadline: string | null): KitQuestion => ({
    number, bucket: "your move", category: "free", default_at, answer_day: null, deadline, move_done: null,
  });

  test("a move with a passed cutoff, no cutoff or one after tomorrow goes under Other moves, never dropped", () => {
    const at = Date.parse("2026-11-20T12:00:00Z");
    const d = needsYou(
      [mv(1, "2026-11-20T08:00:00Z", null), mv(2, null, null), mv(3, "2026-11-25T08:00:00Z", null), mv(4, "2026-11-20T18:00:00Z", null)],
      "2026-11-20",
      "UTC",
      at,
    );
    expect(d.today.map((e) => [e.q.number, e.label])).toEqual([[4, "Default stands at"]]);
    expect(d.other.map((e) => [e.q.number, e.label])).toEqual([
      [1, "Cutoff passed"],
      [3, "Default stands at"],
      [2, "No cutoff listed"],
    ]);
  });

  test("a move with only a written deadline ends at 00:00 UTC the day after it", () => {
    expect(moveCutoff(mv(1, null, "2026-11-20"))).toEqual({ at: "2026-11-21T00:00:00Z", label: "Deadline ends" });
    expect(moveCutoff(mv(1, null, "soon"))).toBeNull();
    const d = needsYou([mv(5, null, "2026-11-20")], "2026-11-20", "UTC", Date.parse("2026-11-20T12:00:00Z"));
    expect(d.tomorrow.map((e) => e.q.number)).toEqual([5]);
  });

  test("an empty desk is three empty sections", () => {
    const d = needsYou([], "2026-11-20", "UTC", 0);
    expect([d.today.length, d.tomorrow.length, d.other.length]).toEqual([0, 0, 0]);
  });
});
