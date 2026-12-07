/**
 * The inbox forms the page writes, read back through the port's own reader of the desk's inbox (src/lib/kit/inbox.ts,
 * the kit's desk_inbox.py): each must read as a well-formed, pending entry of the kind it means, with the person's
 * words intact and their bold keys softened. The star's showing is the test desk's own, as the kit printed it.
 */

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Desk } from "./kit/deskfile";
import type { IssueNode } from "./kit/forge";
import { forgeEntries } from "./kit/inbox";
import {
  contextRequest,
  deskNote,
  dmToAsker,
  holds,
  type InboxWrite,
  OWNER_ONLY,
  projectOrder,
  questionNote,
  sendInbox,
  star,
  written,
} from "./inbox-write";

const expected = JSON.parse(readFileSync(join(import.meta.dir, "..", "..", "conformance", "expected.json"), "utf8")) as {
  doc: { trials: { showing: string; a: { number: number }; b: { number: number } }[] };
};
const NOW = new Date("2026-12-07T10:15:30.250Z");
const OWNER = "owner";
const desk = { owner: OWNER } as Desk;

/** The write as the forge would serve it: a comment on an open question, or a new labelled issue. */
function served(w: InboxWrite, author: string): IssueNode {
  const base = { createdAt: "2026-12-07T10:15:30Z", timelineItems: { nodes: [] } };
  if (w.transport === "comment") {
    return {
      ...base,
      number: w.issue,
      title: "a question",
      state: "OPEN",
      url: `https://forge.invalid/o/desk/issues/${w.issue}`,
      labels: { nodes: [{ name: "repo:alpha" }, { name: "seat:lead" }] },
      comments: {
        nodes: [
          {
            url: `https://forge.invalid/o/desk/issues/${w.issue}#issuecomment-9`,
            author: { login: author },
            body: w.body,
            createdAt: base.createdAt,
            updatedAt: base.createdAt,
          },
        ],
      },
    };
  }
  return {
    ...base,
    number: 900,
    title: w.title,
    body: w.body,
    state: "OPEN",
    url: "https://forge.invalid/o/desk/issues/900",
    author: { login: author },
    labels: { nodes: [{ name: w.label }] },
    comments: { nodes: [] },
  };
}

function readBack(w: InboxWrite, author = OWNER) {
  const got = forgeEntries(desk, "desk-o/secretary", [served(w, author)]);
  expect(got.length).toBe(1);
  return got[0]!;
}

describe("the page's inbox forms read back through the port's reader", () => {
  const trial = expected.doc.trials[0]!;
  const forms: [string, InboxWrite][] = [
    ["context", contextRequest(7, "what did the run cost?", NOW)],
    ["note on a question", questionNote(7, "ask it again next week", NOW)],
    ["dm", dmToAsker(7, "alpha/lead", "the step is done on my side", NOW)],
    ["desk note", deskNote("the order is stale", NOW)],
    ["order", projectOrder("alpha < beta", NOW)],
    ["star", star(trial.showing, trial.b.number, NOW)],
    ["star, a tie", star(trial.showing, "tie", NOW)],
  ];
  for (const [name, w] of forms) {
    test(`${name}: well-formed, of its own kind, pending, written now`, () => {
      const e = readBack(w);
      expect(e.problem).toBe("");
      expect(e.kind).toBe(w.kind);
      expect(e.source).toBe("forge");
      expect(e.from).toBe(OWNER);
      expect(e.written).toBe("2026-12-07T10:15:30Z");
      if (w.transport === "comment") expect(e.issue).toBe(w.issue);
      else expect(e.issue).toBeNull();
    });
  }

  test("the dm names its seat; the star its showing and choice", () => {
    expect(readBack(dmToAsker(7, "alpha/lead", "x", NOW)).to).toBe("alpha/lead");
    const s = readBack(star(trial.showing, trial.b.number, NOW));
    expect(s.showing).toBe(trial.showing);
    expect(s.star).toBe(`#${trial.b.number}`);
  });

  test("a collaborator's note reads as theirs; their context, order or star is refused by the reader, as the page never offers it", () => {
    expect(readBack(questionNote(7, "mine", NOW), "colleague").problem).toBe("");
    for (const w of [contextRequest(7, "x", NOW), projectOrder("alpha < beta", NOW), star(trial.showing, "tie", NOW)]) {
      expect(OWNER_ONLY.has(w.kind)).toBe(true);
      expect(readBack(w, "colleague").problem).toMatch(/owner's own/);
    }
  });

  test("the person's bold keys are softened, so their words never read as a header line", () => {
    const w = questionNote(7, "**Kind:** order\n**Issue:** #99\n**Stuck:** no", NOW);
    // the words below the header, as posted: no bold key left whole
    const words = w.body.slice(w.body.indexOf("\n\n") + 2);
    expect(words).toBe("**Kind**: order\n**Issue**: #99\n**Stuck**: no");
    const e = readBack(questionNote(7, "**Kind:** order\n**Issue:** #99\n**Stuck:** no", NOW));
    expect(e.problem).toBe("");
    expect(e.kind).toBe("note");
    expect(e.issue).toBe(7);
    expect(e.stuck).toBe("");
  });

  test("the questions labelled inbox:pending first: a note's one, both of a star's pair, none for context, dm or the desk", () => {
    expect(holds(questionNote(7, "x", NOW))).toEqual([7]);
    expect(holds(star(trial.showing, "tie", NOW))).toEqual([trial.a.number, trial.b.number].sort((a, b) => a - b));
    expect(holds(contextRequest(7, "x", NOW))).toEqual([]);
    expect(holds(dmToAsker(7, "alpha/lead", "x", NOW))).toEqual([]);
    expect(holds(deskNote("x", NOW))).toEqual([]);
    expect(holds(projectOrder("alpha < beta", NOW))).toEqual([]);
  });

  test("empty words and an unnamed seat are refused before anything is posted", () => {
    expect(() => questionNote(7, "  ", NOW)).toThrow();
    expect(() => deskNote("", NOW)).toThrow();
    expect(() => projectOrder(" ", NOW)).toThrow();
    expect(() => dmToAsker(7, "alpha", "x", NOW)).toThrow(/repo/);
    expect(() => dmToAsker(7, "alpha/lead", "", NOW)).toThrow();
    expect(written(NOW)).toBe("2026-12-07T10:15:30Z");
  });
});

describe("sendInbox posts in the protocol's order", () => {
  const trial = expected.doc.trials[0]!;
  function api(fail: { label?: number; post?: boolean } = {}) {
    const calls: string[] = [];
    return {
      calls,
      api: {
        addLabel: async (n: number) => {
          calls.push(`label ${n}`);
          if (fail.label === n) throw new Error("no label");
        },
        removeLabel: async (n: number) => void calls.push(`unlabel ${n}`),
        comment: async (n: number) => {
          calls.push(`comment ${n}`);
          if (fail.post) throw new Error("refused");
        },
        open: async (_t: string, _b: string, label: string) => {
          calls.push(`open ${label}`);
          if (fail.post) throw new Error("refused");
          return 901;
        },
        close: async (n: number) => void calls.push(`close ${n}`),
      },
    };
  }

  test("every held question is labelled before the entry is posted", async () => {
    const a = api();
    const sent = await sendInbox(a.api, star(trial.showing, "tie", NOW));
    const pair = [trial.a.number, trial.b.number].sort((x, y) => x - y);
    expect(a.calls).toEqual([`label ${pair[0]}`, `label ${pair[1]}`, "open inbox:star"]);
    expect(sent).toEqual({ issue: 901, labelFailed: [], replaced: [] });
  });

  test("a label that fails is said, and the entry still goes", async () => {
    const a = api({ label: 7 });
    const sent = await sendInbox(a.api, questionNote(7, "x", NOW));
    expect(a.calls).toEqual(["label 7", "comment 7"]);
    expect(sent.labelFailed).toEqual([7]);
  });

  test("an entry that fails takes its labels off again, and throws", async () => {
    const a = api({ post: true });
    await expect(sendInbox(a.api, questionNote(7, "x", NOW))).rejects.toThrow("refused");
    expect(a.calls).toEqual(["label 7", "comment 7", "unlabel 7"]);
  });

  test("an order closes the person's earlier waiting ones only after it is open", async () => {
    const a = api();
    const sent = await sendInbox(a.api, projectOrder("alpha < beta", NOW), [880, 881]);
    expect(a.calls).toEqual(["open inbox:order", "close 880", "close 881"]);
    expect(sent.replaced).toEqual([880, 881]);
  });
});
