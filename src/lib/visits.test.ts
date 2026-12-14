import { describe, expect, test } from "bun:test";
import { fingerprint, readSeen, seenKey, type Visitable, visit } from "./visits";

const q = (number: number, over: Partial<Visitable> = {}): Visitable => ({
  number,
  title: `question ${number}`,
  body: "body",
  labels: ["repo:a", "seat:b"],
  comments: 0,
  updated: "2026-12-14T00:00:00Z",
  ...over,
});

describe("visit", () => {
  test("the first complete visit marks nothing and stores every question", () => {
    const qs = [q(1), q(2)];
    const v = visit(null, qs, true);
    expect(v.marks.size).toBe(0);
    expect(Object.keys(v.next!).sort()).toEqual(["1", "2"]);
  });

  test("after it, a question not stored is New, one whose fingerprint moved is Changed, the rest unmarked", () => {
    const first = visit(null, [q(1), q(2)], true).next;
    const v = visit(first, [q(1), q(2, { comments: 1 }), q(3)], true);
    expect([...v.marks.entries()].sort()).toEqual([
      [2, "changed"],
      [3, "new"],
    ]);
  });

  test("an incomplete reading marks nothing and keeps the stored map as it was", () => {
    const first = visit(null, [q(1)], true).next;
    const v = visit(first, [q(1, { title: "moved" }), q(9)], false);
    expect(v.marks.size).toBe(0);
    expect(v.next).toBe(first);
  });

  test("a question gone from the desk leaves the map, and coming back is New", () => {
    const first = visit(null, [q(1), q(2)], true).next;
    const second = visit(first, [q(1)], true).next;
    expect(Object.keys(second!)).toEqual(["1"]);
    expect(visit(second, [q(1), q(2)], true).marks.get(2)).toBe("new");
  });
});

describe("fingerprint", () => {
  test("each covered field moves it; label order does not", () => {
    const base = fingerprint(q(1));
    for (const over of [{ title: "x" }, { body: "x" }, { labels: ["repo:a"] }, { comments: 2 }, { updated: "2026-12-15T00:00:00Z" }])
      expect([over, fingerprint(q(1, over))]).not.toEqual([over, base]);
    expect(fingerprint(q(1, { labels: ["seat:b", "repo:a"] }))).toBe(base);
  });
});

describe("the stored map", () => {
  test("absent or unreadable reads as no visit, never as an empty one", () => {
    expect(readSeen(null)).toBeNull();
    expect(readSeen("{not json")).toBeNull();
    expect(readSeen("[1,2]")).toBeNull();
    expect(readSeen("{}")).toEqual({});
    expect(readSeen('{"1":"ab","2":3}')).toEqual({ "1": "ab" });
  });
  test("one map per desk and viewer, case-folded", () => {
    expect(seenKey("Org/Desk", "Me")).toBe(seenKey("org/desk", "me"));
    expect(seenKey("org/desk", "me")).not.toBe(seenKey("org/desk", "you"));
  });
});
