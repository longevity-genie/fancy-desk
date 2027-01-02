import { describe, expect, test } from "bun:test";
import { fetchIssues, fetchReactions, fetchAllReactions, nextCursor, ForgeError, withParents, type GraphQL, type IssueNode } from "./forge";

// A fake forge answering each page by the cursor asked (issues.next_cursor, kit v0.8.17).
function pages(answers: Record<string, unknown>): GraphQL {
  return async (_q, v) => answers[String(v.after ?? "")];
}
const issue = (n: number) => ({ number: n, id: `I${n}`, title: "t", body: "", labels: { nodes: [] }, comments: { nodes: [] }, timelineItems: { nodes: [] } });
const page = (nodes: unknown[], info: unknown) => ({ repository: { issues: { pageInfo: info, nodes } } });

describe("paging to the end", () => {
  test("two pages are read once each, in order", async () => {
    const got = await fetchIssues(pages({ "": page([issue(1)], { hasNextPage: true, endCursor: "c1" }), c1: page([issue(2)], { hasNextPage: false, endCursor: null }) }), "o/r", "OPEN");
    expect(got.map((i) => i.number)).toEqual([1, 2]);
  });
  for (const [kind, fetcher] of [["issues", fetchIssues], ["reactions", fetchReactions], ["all reactions", fetchAllReactions]] as const) {
    test(`${kind}: a cursor given twice is refused, not looped on`, async () => {
      const loop = pages({ "": page([issue(1)], { hasNextPage: true, endCursor: "c1" }), c1: page([issue(2)], { hasNextPage: true, endCursor: "c1" }) });
      await expect((fetcher as typeof fetchIssues)(loop, "o/r", "OPEN")).rejects.toThrow(ForgeError);
    });
    test(`${kind}: a page with no page status is refused`, async () => {
      await expect((fetcher as typeof fetchIssues)(pages({ "": page([issue(1)], undefined) }), "o/r", "OPEN")).rejects.toThrow(ForgeError);
    });
  }
});


describe("a listing holds only the state asked for", () => {
  for (const [kind, fetcher] of [["issues", fetchIssues], ["reactions", fetchReactions]] as const) {
    test(`${kind}: a closed issue in a read of the open ones is refused`, async () => {
      const got = pages({ "": page([{ ...issue(1), state: "OPEN" }, { ...issue(2), state: "CLOSED" }], { hasNextPage: false, endCursor: null }) });
      await expect((fetcher as typeof fetchIssues)(got, "o/r", "OPEN")).rejects.toThrow(/came back CLOSED/);
    });
    test(`${kind}: issues in the state asked, or naming none, are read`, async () => {
      const got = pages({ "": page([{ ...issue(1), state: "open" }, issue(2)], { hasNextPage: false, endCursor: null }) });
      await (fetcher as typeof fetchIssues)(got, "o/r", "OPEN");
    });
  }
});

describe("nextCursor", () => {
  test("the end, a new cursor, and each malformed status", () => {
    const seen = new Set<string>();
    expect(nextCursor({ hasNextPage: false, endCursor: null }, seen, "x")).toBeNull();
    expect(nextCursor({ hasNextPage: true, endCursor: "a" }, seen, "x")).toBe("a");
    expect(seen.has("a")).toBe(true);
    for (const bad of [null, {}, { hasNextPage: "yes" }, { hasNextPage: true, endCursor: " " }, { hasNextPage: true, endCursor: 5 }, { hasNextPage: true, endCursor: "a" }]) {
      expect(() => nextCursor(bad, seen, "x")).toThrow(ForgeError);
    }
  });
});

describe("an issue's own connections", () => {
  test("a comments page repeating its cursor is refused", async () => {
    const i = { ...issue(1), comments: { nodes: [], pageInfo: { hasNextPage: true, endCursor: "k" } } };
    const gql: GraphQL = async (_q, v) => (v.id ? { node: { comments: { nodes: [], pageInfo: { hasNextPage: true, endCursor: "k" } } } } : page([i], { hasNextPage: false, endCursor: null }));
    await expect(fetchIssues(gql, "o/r", "OPEN")).rejects.toThrow(ForgeError);
  });
  test("a continuation page with no page status is refused, not read as the end", async () => {
    const i = { ...issue(1), comments: { nodes: [], pageInfo: { hasNextPage: true, endCursor: "k" } } };
    const gql: GraphQL = async (_q, v) => (v.id ? { node: { comments: { nodes: [], pageInfo: null } } } : page([i], { hasNextPage: false, endCursor: null }));
    await expect(fetchIssues(gql, "o/r", "OPEN")).rejects.toThrow(ForgeError);
  });
  test("comments that are no list are refused", async () => {
    const i = { ...issue(1), comments: { nodes: "x", pageInfo: { hasNextPage: false, endCursor: null } } };
    await expect(fetchIssues(pages({ "": page([i], { hasNextPage: false, endCursor: null }) }), "o/r", "OPEN")).rejects.toThrow(ForgeError);
  });
});

describe("ForgeError display (v0.8.32, v0.8.59)", () => {
  test("keeps the raw reply out", () => {
    expect(new ForgeError("gh api /repos/x: secret body", 404).display).toBe("forge request failed (HTTP 404)");
    // v0.8.59: the text is never read for the display; the caller names it
    expect(new ForgeError("gh: not logged in to github.com").display).toBe("forge request failed");
    expect(new ForgeError("x", null, "gh timed out").display).toBe("gh timed out");
    expect(new ForgeError("x", 401, "gh timed out").display).toBe("forge request failed (HTTP 401)");
    expect(new ForgeError("/home/x/bin/gh exited 1").display).toBe("forge request failed");
  });
});

describe("withParents keeps one reading per issue (v0.8.37)", () => {
  const node = (number: number, state: string, updatedAt?: string, parent?: number) =>
    ({ number, title: "", createdAt: "2026-12-01T00:00:00Z", state, labels: { nodes: [{ name: state }] },
       comments: { nodes: [] }, ...(updatedAt ? { updatedAt } : {}), ...(parent ? { parent: { number: parent } } : {}) }) as unknown as IssueNode;
  test("a move between the two reads stands under its later state, and its child sees that state", () => {
    const got = withParents(
      [node(1, "OPEN", "2026-12-02T00:00:00Z"), node(2, "OPEN", "2026-12-02T00:00:00Z", 1)],
      [node(1, "CLOSED", "2026-12-03T00:00:00Z")],
    );
    expect(got.open.map((n) => n.number)).toEqual([2]);
    expect(got.closed.map((n) => n.number)).toEqual([1]);
    expect(got.open[0]!.parent?.state).toBe("CLOSED");
  });
  test("a pair with no time is unknown: dropped, its child keeps only the number", () => {
    const got = withParents([node(1, "OPEN"), node(2, "OPEN", "2026-12-02T00:00:00Z", 1)], [node(1, "CLOSED")]);
    expect([...got.open, ...got.closed].map((n) => n.number)).toEqual([2]);
    expect(got.open[0]!.parent).toEqual({ number: 1 });
  });
});

describe("page size (kit v0.8.45)", () => {
  for (const [kind, fetcher] of [["issues", fetchIssues], ["reactions", fetchReactions], ["all reactions", fetchAllReactions]] as const) {
    test(`${kind}: a whole read asks 25 issues a page`, async () => {
      const asked: string[] = [];
      const gql: GraphQL = async (q) => {
        asked.push(q);
        return page([], { hasNextPage: false, endCursor: null });
      };
      await fetcher(gql, "o/r", "OPEN");
      expect(asked.length).toBe(1);
      expect(asked[0]).toMatch(/issues\(first: 25,/);
    });
  }
});
