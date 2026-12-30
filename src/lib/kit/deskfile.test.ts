import { describe, expect, test } from "bun:test";
import { NotADesk, Question, finish, parseWhen } from "./deskfile";
import { PyValueError } from "./py";

// deskfile.finish (kit v0.8.26, #2105): the term is read whatever stopped a field before it.
function q(fields: Record<string, string>): Question {
  const x = new Question("q.md");
  x.fields = fields;
  finish(x);
  return x;
}
const whole = { severity: "S3", blocks: "nothing", deadline: "none", asked: "2026-11-18" };

describe("finish reads the term", () => {
  test("of a whole question", () => {
    const x = q({ ...whole, term: "3 days" });
    expect([x.problem, x.termDays]).toEqual(["", 3]);
  });
  test("of an unfinished question, keeping the first problem", () => {
    const { deadline: _, ...noDeadline } = whole;
    const x = q({ ...noDeadline, term: "3 days" });
    expect([x.problem, x.termDays]).toEqual(["deadline missing", 3]);
  });
  test("a malformed term is the problem only when nothing came before it", () => {
    expect(q({ ...whole, term: "soon" }).problem).toBe("term 'soon'");
    const { asked: _, ...noAsked } = whole;
    const x = q({ ...noAsked, term: "soon" });
    expect([x.problem, x.termDays]).toEqual(["asked missing", null]);
  });
  test("no term leaves the desk's default", () => {
    expect(q(whole).termDays).toBeNull();
  });
});

describe("parseWhen's refusal", () => {
  test("keeps the quoted input in the message and out of its display (deskfile._invalid)", () => {
    let e: unknown;
    try { parseWhen("2026-11-18T10:00:00"); } catch (x) { e = x; }
    expect(e).toBeInstanceOf(PyValueError);
    expect([(e as PyValueError).message, (e as PyValueError).display]).toEqual(["time '2026-11-18T10:00:00' has no zone", "time has no zone"]);
  });
});

describe("NotADesk display (v0.8.32)", () => {
  test("names only the kind of fault", () => {
    expect(new NotADesk("no desk is configured in /home/x/person.toml").display).toBe("no desk is configured");
    expect(new NotADesk("/home/x/person.toml: bad toml at line 3").display).toBe("check the desk configuration in person.toml");
  });
});
