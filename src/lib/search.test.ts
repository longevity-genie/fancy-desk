import { describe, expect, test } from "bun:test";
import { type Findable, matches, parseSearch, type Search } from "./search";

const ok = (term: string): Search => {
  const s = parseSearch(term);
  if ("error" in s) throw new Error(s.error);
  return s;
};
const err = (term: string): string => {
  const s = parseSearch(term);
  if (!("error" in s)) throw new Error(`no refusal for ${term}`);
  return s.error;
};

const rec = (over: Partial<Findable> = {}): Findable => ({
  type: "question",
  number: 174,
  title: "Publish the re-curated Longevity Map",
  text: "Run this in a clone",
  repo: "just-dna-lite",
  seat: "lead",
  labels: ["S3", "repo:just-dna-lite"],
  priority: 3,
  ...over,
});

describe("parseSearch", () => {
  test("words and filters split, quotes group, any key case", () => {
    const s = ok('Type:move repo:Just-DNA-Lite "longevity map"');
    expect(s.types).toEqual(["move"]);
    expect(s.repo).toBe("just-dna-lite");
    expect(s.words).toEqual(["longevity map"]);
  });

  test("a number alone, with or without #, is an exact number", () => {
    expect(ok("#174").number).toBe(174);
    expect(ok("174").number).toBe(174);
    expect(ok("0174").number).toBeNull();
    expect(ok("174 map").number).toBeNull();
  });

  test("a link is text, not a filter", () => {
    expect(ok("https://example.org").words).toEqual(["https://example.org"]);
  });

  test("each refusal in words", () => {
    expect(err('"open')).toBe("Close the quotation marks in your search.");
    expect(err("colour:red")).toBe("Unknown filter colour. Try type, priority, label, repo or seat.");
    expect(err("repo:a repo:b")).toBe("Give repo one value.");
    expect(err("repo:")).toBe("Give repo one value.");
    expect(err("type:plan")).toContain("Available types");
    expect(err("priority:P9")).toBe("Use priority:P1 through priority:P5.");
    expect(err("type:epic priority:2")).toBe("Priority and label only apply to open questions, moves and conflicts.");
  });

  test("priority narrows to open records; P and digits both read", () => {
    const s = ok("priority:p2");
    expect(s.priority).toBe(2);
    expect(s.types).toEqual(["question", "move", "conflict"]);
    expect(ok("priority:4").priority).toBe(4);
  });
});

describe("matches", () => {
  test("every filter must hold, in any case, and every word somewhere", () => {
    expect(matches(ok("repo:JUST-DNA-LITE map clone"), rec())).toBe(true);
    expect(matches(ok("repo:mitoage"), rec())).toBe(false);
    expect(matches(ok("seat:lead label:s3 priority:3"), rec())).toBe(true);
    expect(matches(ok("priority:2"), rec())).toBe(false);
    expect(matches(ok("map nowhere"), rec())).toBe(false);
  });
  test("a number matches that number only, whatever the words say", () => {
    expect(matches(ok("#174"), rec())).toBe(true);
    expect(matches(ok("#17"), rec())).toBe(false);
  });
  test("a type filter keeps only that type", () => {
    expect(matches(ok("type:epic"), rec())).toBe(false);
    expect(matches(ok("type:question"), rec())).toBe(true);
  });
  test("no filters and no words is everything of the allowed types", () => {
    expect(matches(ok(""), rec({ type: "closed", priority: null }))).toBe(true);
  });
});
