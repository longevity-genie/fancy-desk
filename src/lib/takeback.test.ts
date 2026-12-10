/**
 * Undo, Pause, the stamp and Closed's chips against the conformance fixture: the kit's own document for it
 * (conformance/expected.json) and the fixture's issues as the forge serves them, read back through the port.
 */

import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeFixture } from "../../conformance/fixture";
import { asEntry } from "./inbox-write";
import { bucket } from "./kit/deskfile";
import { type IssueNode, toQuestion } from "./kit/forge";
import { chipsLeave, PAUSE_WORDS, pause, searchLeaves, stampOffered, undoNote, undoTarget } from "./takeback";

const here = new URL(".", import.meta.url).pathname;
const doc = (JSON.parse(readFileSync(join(here, "..", "..", "conformance", "expected.json"), "utf8")) as {
  doc: {
    desk: { owner: string };
    questions: { number: number; bucket: string; move_done: unknown; notice: { by: string } | null }[];
  };
}).doc;
const owner = doc.desk.owner;
const SEC = "desk-o/secretary";
const tmp = mkdtempSync(join(tmpdir(), "fancy-desk-takeback-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
const { gh } = writeFixture(tmp);
const open = (JSON.parse(readFileSync(join(gh, "graphql.json"), "utf8")) as {
  data: { repository: { issues: { nodes: IssueNode[] } } };
}).data.repository.issues.nodes.map((n) => ({
  ...n,
  state: n.state || "OPEN",
  // GitHub serves every comment with its permalink (the kit's query asks for it); the fixture's plain ones lack it
  comments: {
    ...n.comments,
    nodes: n.comments.nodes.map((c, i) => ({ url: `https://forge.invalid/o/desk/issues/${n.number}#issuecomment-${n.number * 1000 + i}`, ...c })),
  },
}));
const node = (n: number) => open.find((x) => x.number === n);

describe("Undo's target", () => {
  const settling = doc.questions.filter((q) => (q.bucket === "settling" || q.bucket === "notice") && q.move_done == null);

  test("the fixture has answers settling by the owner and by someone else, so the rule is exercised", () => {
    expect(settling.some((q) => q.bucket === "settling")).toBe(true);
    expect(settling.some((q) => q.bucket === "notice")).toBe(true);
  });

  test("deleting the comment it names takes that person's answer away, as the port reads it afterwards", () => {
    let undone = 0;
    for (const q of settling) {
      const who = q.bucket === "notice" ? q.notice!.by : owner;
      const t = undoTarget(node(q.number), who, owner, SEC);
      if (!t.ok) {
        expect(t.why).toMatch(/relay|not yours/);
        continue;
      }
      const n = node(q.number)!;
      const i = n.comments.nodes.findIndex((c) => (c.url ?? "").endsWith(`#issuecomment-${t.comment}`));
      expect(i).toBeGreaterThanOrEqual(0);
      expect((n.comments.nodes[i]!.author?.login ?? "").toLowerCase()).toBe(who.toLowerCase());
      const after = { ...n, comments: { ...n.comments, nodes: n.comments.nodes.filter((_, j) => j !== i) } };
      const qa = toQuestion(after, owner, SEC);
      const still = qa.answered() && (qa.answerer(owner) || owner).toLowerCase() === who.toLowerCase();
      expect(still && ["settling", "notice"].includes(bucket(qa, owner))).toBe(false);
      undone++;
    }
    expect(undone).toBeGreaterThan(0);
  });

  test("anyone but the answerer, a closed question, a withdrawn one and one waiting are refused, each saying why", () => {
    const notice = settling.find((q) => q.bucket === "notice")!;
    expect(undoTarget(node(notice.number), owner, owner, SEC)).toEqual({ ok: false, why: `the answer that stands is ${notice.notice!.by}'s, not yours` });
    expect(undoTarget(undefined, owner, owner, SEC)).toMatchObject({ ok: false, why: expect.stringMatching(/late answer/) });
    const withdrawn = doc.questions.find((q) => q.bucket === "withdrawn")!;
    expect(undoTarget(node(withdrawn.number), owner, owner, SEC)).toMatchObject({ ok: false, why: expect.stringMatching(/withdrew/) });
    const waiting = doc.questions.find((q) => q.bucket === "waiting")!;
    expect(undoTarget(node(waiting.number), owner, owner, SEC)).toMatchObject({ ok: false, why: expect.stringMatching(/no answer/) });
    // answered, but no longer settling: a move stands on it, so its answer is no more to take back
    const moved = doc.questions.find((q) => q.bucket === "your move")!;
    expect(toQuestion(node(moved.number)!, owner, SEC).answered()).toBe(true);
    for (const login of [owner, "colleague"]) {
      expect(undoTarget(node(moved.number), login, owner, SEC)).toMatchObject({ ok: false, why: expect.stringMatching(/no answer is settling/) });
    }
    const owned = settling.find((q) => undoTarget(node(q.number), q.bucket === "notice" ? q.notice!.by : owner, owner, SEC).ok)!;
    const n = node(owned.number)!;
    const bare = { ...n, comments: { ...n.comments, nodes: n.comments.nodes.map(({ url: _url, ...c }) => c) } };
    expect(undoTarget(bare, owned.bucket === "notice" ? owned.notice!.by : owner, owner, SEC)).toMatchObject({ ok: false, why: expect.stringMatching(/unknown which comment/) });
  });
});

describe("Undo's and Pause's notes, and Pause's answer", () => {
  const now = new Date("2026-11-20T12:00:00Z");

  test("each note reads back through the port as a well-formed note on its question", () => {
    for (const w of [undoNote(7, now), pause(7, owner, owner, now).note]) {
      const e = asEntry(w, owner);
      expect([e.kind, e.issue, e.problem]).toEqual(["note", 7, ""]);
      expect(w.body).toMatch(/Urgent:/);
    }
  });

  test("Pause is the owner's late answer, and a collaborator's in the form the kit reads as theirs", () => {
    const closed = { ...node(doc.questions.find((q) => q.bucket === "waiting")!.number)! };
    for (const login of [owner, "colleague"]) {
      const body = pause(7, login, owner, now).answer;
      const n = {
        ...closed,
        comments: { nodes: [...closed.comments.nodes, { author: { login }, body, createdAt: "2026-11-20T12:00:00Z", updatedAt: "2026-11-20T12:00:00Z" }] },
      };
      const q = toQuestion(n, owner, SEC);
      expect(q.answered()).toBe(true);
      expect((q.answerer(owner) || owner).toLowerCase()).toBe(login.toLowerCase());
      expect(body).toContain(PAUSE_WORDS);
    }
  });
});

describe("the stamp and Closed's chips", () => {
  test("the stamp is offered on a close on the default and a moot one, never twice, never on another kind", () => {
    expect(stampOffered("default", false)).toBe(true);
    expect(stampOffered("moot", false)).toBe(true);
    expect(stampOffered("default", true)).toBe(false);
    for (const k of ["you", "someone", "elsewhere", "withdrawn", "retracted", "hand", "other", null]) expect(stampOffered(k, false)).toBe(false);
  });

  test("a hidden kind and the stamped ones leave; an unknown kind is never hidden; nothing hidden leaves all", () => {
    const qs = [1, 2, 3, 4].map((number) => ({ number }));
    const kinds: Record<number, string | null> = { 1: "default", 2: "you", 3: null, 4: "default" };
    const kindOf = (n: number) => kinds[n] ?? null;
    const stamped = (n: number) => n === 4;
    expect(chipsLeave(qs, kindOf, stamped, new Set())).toEqual(qs);
    expect(chipsLeave(qs, kindOf, stamped, new Set(["default"])).map((q) => q.number)).toEqual([2, 3]);
    expect(chipsLeave(qs, kindOf, stamped, new Set(["stamped"])).map((q) => q.number)).toEqual([1, 2, 3]);
    expect(chipsLeave(qs, kindOf, stamped, new Set(["you", "default", "stamped"])).map((q) => q.number)).toEqual([3]);
  });

  test("the search leaves by number or by title words, every word, case ignored; blank leaves all", () => {
    const qs = [
      { number: 7, title: "Move the pin to v0.1.356" },
      { number: 70, title: "Which chart for Stats?" },
      { number: 356, title: "Retire the old pool" },
    ];
    const nums = (t: string) => searchLeaves(qs, t).map((q) => q.number);
    expect(searchLeaves(qs, "")).toEqual(qs);
    expect(nums("   ")).toEqual([7, 70, 356]);
    expect(nums("#")).toEqual([7, 70, 356]);
    expect(nums("7")).toEqual([7]);
    expect(nums("#70")).toEqual([70]);
    expect(nums("356")).toEqual([7, 356]);
    expect(nums("PIN")).toEqual([7]);
    expect(nums("the pool")).toEqual([356]);
    expect(nums("stats chart")).toEqual([70]);
    expect(nums("nothing")).toEqual([]);
    expect(nums("#7 pool")).toEqual([]);
  });
});
