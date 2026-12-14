import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeFixture } from "../../conformance/fixture";
import type { DeskSource } from "./kit/export";
import type { IssueNode } from "./kit/forge";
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
  restQuestion,
  sharedReads,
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
  const r = restQuestion(i);
  if (r === null) throw new Error("not a question");
  return r;
};

describe("restQuestion", () => {
  test("reads repo, seat, severity and tag from the labels, whatever their order", () => {
    const r = q(issue(1, ["tag:production", "seat:lead", "S2", "repo:alpha"], "2026-11-01T00:00:00Z"));
    expect([r.repo, r.seat, r.severity, r.tag]).toEqual(["alpha", "lead", 2, "production"]);
    expect(r.body).toBe("");
  });
  test("a pull request is no question", () => {
    expect(restQuestion(issue(2, [], "2026-11-01T00:00:00Z", { pull_request: {} }))).toBeNull();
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
    const made = restQuestion({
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
      expect(restQuestion(issue(1, ["repo:a", kind], "2026-01-01T00:00:00Z"))!.epic).toBe(true);
    }
    expect(restQuestion(issue(1, ["repo:a", "seat:lead"], "2026-01-01T00:00:00Z"))!.epic).toBe(false);
  });
});

// The fixture's open issues as the kit's GraphQL query serves them (conformance/fixture.ts).
const tmp = mkdtempSync(join(tmpdir(), "fancy-desk-desk-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
const nodes = (JSON.parse(readFileSync(join(writeFixture(tmp).gh, "graphql.json"), "utf8")) as {
  data: { repository: { issues: { nodes: IssueNode[] } } };
}).data.repository.issues.nodes;
const DESK = "o/desk";
/** The same issue as GitHub's REST answer would carry it, for comparing the two reads. */
const asRest = (n: IssueNode): RawIssue => ({
  number: n.number,
  title: n.title,
  html_url: n.url ?? `https://github.com/${DESK}/issues/${n.number}`,
  body: n.body ?? null,
  created_at: n.createdAt,
  updated_at: n.updatedAt ?? n.createdAt,
  comments: n.comments.nodes.length,
  labels: n.labels.nodes.map((l) => ({ name: l.name })),
});

describe("toQuestion, from the kit's issue nodes", () => {
  test("the fixture has open issues with labels and comments to compare", () => {
    expect(nodes.length).toBeGreaterThan(0);
    expect(nodes.some((n) => n.comments.nodes.length > 0)).toBe(true);
    expect(nodes.some((n) => n.labels.nodes.length > 0)).toBe(true);
  });
  test("a card from a node is the card the REST read gave, for every open issue of the fixture", () => {
    for (const n of nodes) expect(toQuestion(n, DESK)).toEqual(restQuestion(asRest(n))!);
  });
  test("a node without a url, an update time or a body: the desk's issue page, the creation time, empty", () => {
    const bare: IssueNode = {
      number: 5,
      title: "t",
      createdAt: "2026-11-01T00:00:00Z",
      labels: { nodes: [{ name: "S1" }, { name: "repo:alpha" }] },
      comments: { nodes: [] },
      timelineItems: { nodes: [] },
      body: null,
    };
    const q = toQuestion(bare, DESK);
    expect([q.url, q.updated, q.body, q.comments, q.severity, q.repo]).toEqual([
      `https://github.com/${DESK}/issues/5`,
      "2026-11-01T00:00:00Z",
      "",
      0,
      1,
      "alpha",
    ]);
  });
});

describe("sharedReads", () => {
  const counting = () => {
    const calls: string[] = [];
    const base = {
      where: DESK,
      issues: (repo: string, state: "OPEN" | "CLOSED") => {
        calls.push(`${repo} ${state}`);
        return Promise.resolve(state === "OPEN" && repo === DESK ? nodes : []);
      },
    } as unknown as DeskSource;
    return { calls, base };
  };
  test("the desk's open issues are read once, whoever asks first, and both get the same nodes", async () => {
    const { calls, base } = counting();
    const { source, open } = sharedReads(base, DESK);
    const [a, b, c] = await Promise.all([open(), source.issues(DESK, "OPEN"), source.issues(DESK, "OPEN")]);
    expect(calls).toEqual([`${DESK} OPEN`]);
    expect(a).toBe(b);
    expect(b).toBe(c);
  });
  test("the closed issues are read once too, apart from the open; another repository's pass through each time", async () => {
    const { calls, base } = counting();
    const { source, open } = sharedReads(base, DESK);
    await Promise.all([source.issues(DESK, "CLOSED"), source.issues(DESK, "OPEN"), source.issues(DESK, "CLOSED"), open()]);
    await source.issues("o/other", "OPEN");
    await source.issues("o/other", "OPEN");
    expect(calls.sort()).toEqual([`${DESK} CLOSED`, `${DESK} OPEN`, "o/other OPEN", "o/other OPEN"]);
  });
  test("each load is its own: a second sharedReads reads again", async () => {
    const { calls, base } = counting();
    await sharedReads(base, DESK).open();
    await sharedReads(base, DESK).open();
    expect(calls).toEqual([`${DESK} OPEN`, `${DESK} OPEN`]);
  });
  const reacting = () => {
    const calls: string[] = [];
    const base = {
      where: DESK,
      issues: (repo: string, state: "OPEN" | "CLOSED") => (calls.push(`issues ${repo} ${state}`), Promise.resolve([])),
      reactions: (repo: string, state: "OPEN" | "CLOSED") => (calls.push(`reactions ${repo} ${state}`), Promise.resolve(new Map())),
    } as unknown as DeskSource;
    return { calls, base };
  };
  test("the reactions are read once per state too; another repository's pass through", async () => {
    const { calls, base } = reacting();
    const { source } = sharedReads(base, DESK);
    const [a, b] = await Promise.all([source.reactions(DESK, "CLOSED"), source.reactions(DESK, "CLOSED")]);
    await source.reactions(DESK, "OPEN");
    await source.reactions("o/other", "CLOSED");
    await source.reactions("o/other", "CLOSED");
    expect(a).toBe(b);
    expect(calls.sort()).toEqual([`reactions ${DESK} CLOSED`, `reactions ${DESK} OPEN`, "reactions o/other CLOSED", "reactions o/other CLOSED"]);
  });
  test("prefetch starts the closed issues and the closed reactions before anyone asks, and the askers get those reads", async () => {
    const { calls, base } = reacting();
    const { source, prefetch } = sharedReads(base, DESK);
    prefetch();
    expect(calls.sort()).toEqual([`issues ${DESK} CLOSED`, `reactions ${DESK} CLOSED`]);
    await Promise.all([source.issues(DESK, "CLOSED"), source.reactions(DESK, "CLOSED")]);
    expect(calls.length).toBe(2);
  });
  test("a prefetched read that fails is the answer later askers get, read once", async () => {
    let n = 0;
    const fail = () => (n++, Promise.reject(new Error("the forge said 502")));
    const base = { issues: fail, reactions: fail } as unknown as DeskSource;
    const { source, prefetch } = sharedReads(base, DESK);
    prefetch();
    await new Promise((r) => setTimeout(r, 0));
    await expect(source.reactions(DESK, "CLOSED")).rejects.toThrow("502");
    await expect(source.issues(DESK, "CLOSED")).rejects.toThrow("502");
    expect(n).toBe(2);
  });
  test("a failed read fails both sides, and is not read again behind their backs", async () => {
    let n = 0;
    const base = { issues: () => (n++, Promise.reject(new Error("the forge said 502"))) } as unknown as DeskSource;
    const { source, open } = sharedReads(base, DESK);
    await expect(open()).rejects.toThrow("502");
    await expect(source.issues(DESK, "OPEN")).rejects.toThrow("502");
    expect(n).toBe(1);
  });
});
