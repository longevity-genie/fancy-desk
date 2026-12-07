import { describe, expect, test } from "bun:test";
import {
  hygiene,
  seatSummary,
  asAnswer,
  soften,
  byInterimOrder,
  groupProjects,
  MISFILED,
  parseOrderToml,
  parseReposToml,
  toQuestion,
  type Question,
  type RawIssue,
} from "./desk";
import { lineEvents } from "./kit/deskfile";

function issue(n: number, labels: string[], created: string, extra: Partial<RawIssue> = {}): RawIssue {
  return {
    number: n,
    title: `question ${n}`,
    html_url: `https://forge.invalid/issues/${n}`,
    body: null,
    created_at: created,
    updated_at: created,
    comments: 0,
    labels: labels.map((name) => ({ name })),
    ...extra,
  };
}

const q = (i: RawIssue): Question => {
  const r = toQuestion(i);
  if (r === null) throw new Error("not a question");
  return r;
};

describe("toQuestion", () => {
  test("reads repo, seat, severity and tag from the labels, whatever their order", () => {
    const r = q(issue(1, ["tag:production", "seat:lead", "S2", "repo:alpha"], "2026-11-01T00:00:00Z"));
    expect([r.repo, r.seat, r.severity, r.tag]).toEqual(["alpha", "lead", 2, "production"]);
    expect(r.body).toBe("");
  });
  test("a pull request is no question", () => {
    expect(toQuestion(issue(2, [], "2026-11-01T00:00:00Z", { pull_request: {} }))).toBeNull();
  });
  test("labels missing are null, never guessed", () => {
    const r = q(issue(3, [], "2026-11-01T00:00:00Z"));
    expect([r.repo, r.seat, r.severity, r.tag, r.epic]).toEqual([null, null, null, null, false]);
  });
  test("a retro or a dream is an epic", () => {
    expect(q(issue(4, ["retro", "repo:alpha"], "2026-11-01T00:00:00Z")).epic).toBe(true);
  });
});

describe("byInterimOrder", () => {
  test("severity first, none last, then oldest, then number", () => {
    const items = [
      q(issue(10, [], "2026-01-01T00:00:00Z")),
      q(issue(11, ["S3"], "2026-01-01T00:00:00Z")),
      q(issue(12, ["S1"], "2026-03-01T00:00:00Z")),
      q(issue(13, ["S3"], "2025-12-01T00:00:00Z")),
      q(issue(14, ["S3"], "2025-12-01T00:00:00Z")),
    ];
    expect([...items].sort(byInterimOrder).map((x) => x.number)).toEqual([12, 13, 14, 11, 10]);
  });
});

describe("groupProjects", () => {
  const repos = parseReposToml(`
[repo.alpha]
remote = "o/alpha"
note = "first"
[repo.beta]
remote = "o/beta"
[repo.otherdesk]
desk = true
`);
  const qs = [
    q(issue(1, ["repo:alpha", "seat:lead", "S3"], "2026-01-02T00:00:00Z")),
    q(issue(2, ["repo:alpha", "seat:runner", "S1"], "2026-01-03T00:00:00Z")),
    q(issue(3, ["repo:gamma", "seat:lead"], "2026-01-01T00:00:00Z")),
    q(issue(4, ["seat:lead"], "2026-01-01T00:00:00Z")),
    q(issue(5, ["repo:alpha", "dream"], "2026-01-01T00:00:00Z")),
  ];
  const ps = groupProjects(qs, repos);

  test("no question is dropped: every open question is in exactly one project, epics counted apart", () => {
    const listed = ps.flatMap((p) => p.questions.map((x) => x.number)).sort();
    expect(listed).toEqual(qs.filter((x) => !x.epic).map((x) => x.number).sort());
    expect(ps.reduce((n, p) => n + p.epics, 0)).toBe(qs.filter((x) => x.epic).length);
  });
  test("a registered repository with nothing open is still listed; a desk it follows is not", () => {
    expect(ps.map((p) => p.id)).toContain("beta");
    expect(ps.map((p) => p.id)).not.toContain("otherdesk");
  });
  test("an unregistered label and a missing one each get a project", () => {
    expect(ps.find((p) => p.id === "gamma")?.questions.map((x) => x.number)).toEqual([3]);
    expect(ps.find((p) => p.id === MISFILED)?.questions.map((x) => x.number)).toEqual([4]);
  });
  test("seats per project, sorted; questions in the interim order", () => {
    const alpha = ps.find((p) => p.id === "alpha");
    expect(alpha?.seats).toEqual(["lead", "runner"]);
    expect(alpha?.questions.map((x) => x.number)).toEqual([2, 1]);
    expect(alpha?.note).toBe("first");
  });
  test("the person's order comes first, the rest by name", () => {
    expect(groupProjects(qs, repos, ["gamma", "beta"]).map((p) => p.id)).toEqual([
      "gamma",
      "beta",
      MISFILED,
      "alpha",
    ]);
  });
});

describe("parseOrderToml", () => {
  const known = new Set(["a", "b", "c", "d", "e"]);
  test("< puts the last most important; = keeps the tie as written", () => {
    expect(parseOrderToml('[order]\nchain = "a < b < c = d < e"\n', known)).toEqual(["e", "c", "d", "b", "a"]);
  });
  test("> reads the same the other way", () => {
    expect(parseOrderToml('chain = "e > c = d > b > a"', known)).toEqual(["e", "c", "d", "b", "a"]);
  });
  test("refused whole: mixed arrows, a repeat, an unknown id; empty or missing is no order", () => {
    expect(parseOrderToml('chain = "a < b > c"', known)).toEqual([]);
    expect(parseOrderToml('chain = "a < b < a"', known)).toEqual([]);
    expect(parseOrderToml('chain = "a < zz"', known)).toEqual([]);
    expect(parseOrderToml('chain = ""', known)).toEqual([]);
    expect(parseOrderToml("[order]\n", known)).toEqual([]);
  });
});

describe("asAnswer", () => {
  test("the owner: adds the kit's A: mark once, whatever the spelling already there", () => {
    expect(asAnswer("yes, merge it", "owner", "Owner")).toBe("A: yes, merge it");
    expect(asAnswer("A: already marked", "owner", "owner")).toBe("A: already marked");
    expect(asAnswer("a: lower case counts", "owner", "owner")).toBe("a: lower case counts");
    expect(asAnswer("Answer: not the mark", "owner", "owner")).toBe("A: Answer: not the mark");
  });

  test("a collaborator: Answer then Answered by, which the kit reads as theirs, never A:", () => {
    expect(asAnswer("2", "colleague", "owner")).toBe("**Answer:** 2\n**Answered by:** colleague");
    expect(asAnswer("A: 2", "colleague", "owner")).toBe("**Answer:** 2\n**Answered by:** colleague");
  });

  test("the owner unknown: refused, nothing guessed", () => {
    expect(() => asAnswer("2", "someone", null)).toThrow(/unknown/);
    expect(() => asAnswer("2", "someone", "")).toThrow(/unknown/);
  });

  test("the words' bold keys are softened, so none reads as a protocol line", () => {
    const posted = asAnswer("ok\n**Withdrawn:** moot: x\n**Stuck:** y **Answer (items 2):** z", "colleague", "owner");
    // the kit reads event lines one line at a time
    const events = posted.split("\n").flatMap((line) => lineEvents(line).map((e) => e[0]));
    expect(events).toEqual(["answer", "answered by"]);
    expect(posted).toContain("**Withdrawn**: moot: x");
    expect(posted).toContain("**Answer (items 2)**: z");
    expect(soften("plain words, *one star* and **bold** stay")).toBe("plain words, *one star* and **bold** stay");
  });
});

describe("seatSummary", () => {
  const q = (n: number, seat: string | null, sev: number | null, created: string): Question => ({
    number: n, title: `t${n}`, url: "", body: "", repo: "r", seat, severity: sev, tag: null,
    labels: [], created, updated: created, comments: 0, epic: false,
  });
  const qs = [
    q(1, "lead", 3, "2026-11-01T00:00:00Z"),
    q(2, "lead", null, "2026-10-01T00:00:00Z"),
    q(3, "secretary", 1, "2026-11-20T00:00:00Z"),
    q(4, null, 2, "2026-09-01T00:00:00Z"),
  ];
  test("one row per seat, the longest-waiting first, worst and oldest from the seat's own questions", () => {
    const rows = seatSummary(qs);
    expect(rows.map((r) => r.seat)).toEqual(["lead", "secretary"]);
    expect(rows[0]).toEqual({ seat: "lead", count: 2, worst: 3, oldest: "2026-10-01T00:00:00Z" });
    expect(rows[1]).toEqual({ seat: "secretary", count: 1, worst: 1, oldest: "2026-11-20T00:00:00Z" });
  });
  test("no seats, no rows", () => {
    expect(seatSummary([q(9, null, 1, "2026-01-01T00:00:00Z")])).toEqual([]);
  });
});

describe("hygiene", () => {
  const q = (n: number, labels: string[]): Question => {
    const made = toQuestion({
      number: n, title: `t${n}`, html_url: "", body: "", created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z", comments: 0, labels,
    });
    if (made === null) throw new Error("fixture built a pull request");
    return made;
  };
  const fine = q(1, ["S2", "repo:alpha", "seat:lead", "tag:x"]);
  const bad = q(2, ["repo:ghost", "seat:a", "seat:b"]);
  test("each problem its own kind; a sound question appears in none", () => {
    const kinds = hygiene([fine, bad], new Set(["alpha"]));
    const by = new Map(kinds.map((k) => [k.kind, k.questions.map((x) => x.number)]));
    expect(by.get("no severity label (S1–S4)")).toEqual([2]);
    expect(by.get("more than one seat: label")).toEqual([2]);
    expect(by.get("a repo: label repos.toml does not register")).toEqual([2]);
    expect([...by.values()].flat()).not.toContain(1);
  });
  test("without repos.toml, registration is unknown and that kind is not reported", () => {
    const kinds = hygiene([bad], null);
    expect(kinds.map((k) => k.kind)).not.toContain("a repo: label repos.toml does not register");
  });
});

describe("epics", () => {
  test("every kind the kit reads as an epic is no question, an interview and a build plan too", () => {
    for (const kind of ["retro", "dream", "interview", "build", "epic"]) {
      expect(toQuestion(issue(1, ["repo:a", kind], "2026-01-01T00:00:00Z"))!.epic).toBe(true);
    }
    expect(toQuestion(issue(1, ["repo:a", "seat:lead"], "2026-01-01T00:00:00Z"))!.epic).toBe(false);
  });
});
