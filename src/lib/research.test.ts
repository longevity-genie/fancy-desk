/**
 * The research reader against the format's own example: the shape block of docs/RESEARCH_FORMAT.md, read from that
 * file at run time, so the reader and the format cannot drift apart unnoticed.
 */

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { needsOwner, parseResearch, stateOf, verdictOf } from "./research";

const here = new URL(".", import.meta.url).pathname;
const formatDoc = readFileSync(join(here, "..", "..", "docs", "RESEARCH_FORMAT.md"), "utf8");
const example = /```markdown\n([\s\S]*?)\n```/.exec(formatDoc)![1]!;

describe("parseResearch on the format's own example", () => {
  const r = parseResearch(example);

  test("reads its format line, glossary and every question and node heading", () => {
    expect(r.format).toBe(/^format: research (\S+)/m.exec(example)![1]!);
    expect(r.glossary).not.toBeNull();
    expect(r.problems).toEqual([]);
    const headings = example.split("\n").filter((l) => l.startsWith("## ") || l.startsWith("### ")).length;
    expect(r.questions.length + r.questions.reduce((n, q) => n + q.nodes.length, 0)).toBe(headings);
  });

  test("each field line lands on the heading above it, with its value", () => {
    const fieldLines = example.split("\n").filter((l) => /^\*\*[^*]+:\*\*\s*\S/.test(l)).length;
    const read = r.questions.reduce((n, q) => n + Object.keys(q.fields).length + q.nodes.reduce((m, x) => m + Object.keys(x.fields).length, 0), 0);
    expect(read).toBe(fieldLines);
    const q = r.questions[0]!;
    expect(q.fields["Owner"]).toBeDefined();
    expect(q.nodes.find((n) => n.kind === "Arm")?.fields["Tests"]).toBeDefined();
  });
});

describe("parseResearch on what does not read", () => {
  test("a heading with a code id, or none, is a problem, never a question", () => {
    const r = parseResearch("## Does it work? {#C12}\n## No id at all\n### Arm: try {#a1-b}\n");
    expect(r.questions).toEqual([]);
    expect(r.problems.length).toBe(3);
  });

  test("an unknown kind is a problem; fenced code is not read", () => {
    const r = parseResearch("## Q {#q}\n### Hunch: maybe {#maybe}\n```\n## Not a question {#nope}\n```\n");
    expect(r.questions.map((q) => q.id)).toEqual(["q"]);
    expect(r.questions[0]!.nodes).toEqual([]);
    expect(r.problems.length).toBe(1);
  });

  test("a field left empty is left out, as the format asks", () => {
    const r = parseResearch("## Q {#q}\n### Arm: a {#a}\n**Result:**\n**State:** planned\n");
    expect(r.questions[0]!.nodes[0]!.fields).toEqual({ State: "planned" });
  });

  test("an empty file is no questions and no problems", () => {
    expect(parseResearch("")).toEqual({ format: null, glossary: null, questions: [], problems: [] });
  });
});

describe("reading a question and an arm", () => {
  const r = parseResearch(
    "## Q {#q}\n**State:** waiting: a new idea\n**Needs:** your pick of the test set\n### Arm: a {#a}\n**Verdict (x-y):** real but under the bar — small\n### Arm: b {#b}\n**State:** running\n",
  );
  const q = r.questions[0]!;
  test("state word and its reason", () => expect(stateOf(q)).toEqual({ word: "waiting", why: "a new idea" }));
  test("a need of the owner, and none when it says nothing", () => {
    expect(needsOwner(q)).toBe("your pick of the test set");
    expect(needsOwner({ ...q, fields: { Needs: "nothing from the owner" } })).toBeNull();
  });
  test("a per-explanation verdict counts; an unscored arm has none", () => {
    expect(verdictOf(q.nodes[0]!)).toBe("real but under the bar");
    expect(verdictOf(q.nodes[1]!)).toBeNull();
  });
});
