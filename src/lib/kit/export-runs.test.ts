import { describe, expect, test } from "bun:test";
import { numberedRuns } from "./export";

describe("numberedRuns (kit v0.8.43)", () => {
  test("a list restarting at 1 does not inherit the heading of the list before it", () => {
    const runs = numberedRuns("**Options.**\n1. Both defaults\n2. Other picks\n1. Store the files.\n2. Run the job.\n");
    expect(runs.map(([headed, run]) => [headed, run.map((o) => o.text)])).toEqual([
      [true, ["Both defaults", "Other picks"]],
      [false, ["Store the files.", "Run the job."]],
    ]);
  });
});
