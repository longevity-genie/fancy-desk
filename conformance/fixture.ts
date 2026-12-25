/**
 * A made-up desk for the conformance test (docs/DECISIONS.md D4): no real question, person or repository. It holds
 * one question of each bucket and the cases the kit's reading turns on (a majority, a reconciliation, a conflict, a
 * partial answer, a relayed note, a late answer, epics and their children, a blocking epic, the owner's stamps, the
 * inbox in files and on the forge with a receipt verified and one from the wrong secretary, the person's quiet hours
 * across a clock change, a Your move ended by the asker, by the person, by the secretary relaying them and retracted,
 * an answer retracted by the secretary, by the relaying seat, by a seat with no standing and on a closed question, an
 * Asked field in prose, deadlines with a reason and unreadable, a list with each item's default, the trial, the order's
 * history), written
 * in the forms the kit's fake `gh` serves (tests/fake-gh in the kit) and the desk's folder holds. `writeFixture`
 * writes it; the kit's export.py and the port both read what it wrote.
 */

import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const NOW = "2026-11-20T12:00Z";
const BOT = "github-actions";
const CREATED = "2026-11-10T10:00:00Z";

interface Comment {
  url?: string;
  author: { login: string };
  body: string;
  createdAt: string;
  updatedAt: string;
}
const C = (login: string, body: string, created: string, updated = created): Comment => ({
  author: { login },
  body,
  createdAt: created,
  updatedAt: updated,
});
/** A comment with its permalink, as an inbox submission or its receipt needs one. */
const CU = (issue: number, id: number, login: string, body: string, created: string): Comment => ({
  url: `https://forge.invalid/o/desk/issues/${issue}#issuecomment-${id}`,
  ...C(login, body, created),
});

function body(o: { blocks?: string; deadline?: string; extra?: string; text?: string } = {}): string {
  const fields = [`**From:** the kit.`];
  if (o.blocks !== "") fields.push(`**Blocks:** ${o.blocks ?? "nothing"}.`);
  if (o.deadline !== "") fields.push(`**Deadline:** ${o.deadline ?? "none"}.`);
  return `${o.text ?? "Text.\n\nIf nobody answers, nothing."}\n\n${fields.join(" ")}${o.extra ? `\n${o.extra}` : ""}`;
}

interface Opts {
  body?: string;
  comments?: Comment[];
  timeline?: { __typename: string; createdAt: string; label: { name: string } }[];
  created?: string;
  updated?: string;
  closedAt?: string;
  parent?: { number: number; state: string };
  subs?: number | null;
  url?: boolean;
  reactions?: [string, string][];
  author?: string;
}

function issue(number: number, title: string, labels: string, o: Opts = {}): Record<string, unknown> {
  const created = o.created ?? CREATED;
  return {
    id: `I_${number}`,
    number,
    title,
    body: o.body ?? body(),
    ...(o.url === false ? {} : { url: `https://forge.invalid/o/desk/issues/${number}` }),
    createdAt: created,
    updatedAt: o.updated ?? o.closedAt ?? created,
    closedAt: o.closedAt ?? null,
    stateReason: o.closedAt ? "COMPLETED" : null,
    author: { login: o.author ?? BOT },
    parent: o.parent ?? null,
    subIssuesSummary: o.subs === undefined ? null : o.subs === null ? null : { total: o.subs },
    labels: { nodes: labels.split(",").filter(Boolean).map((name) => ({ name })) },
    comments: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: o.comments ?? [] },
    timelineItems: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: o.timeline ?? [] },
    ...(o.reactions
      ? { reactions: { nodes: o.reactions.map(([login, at]) => ({ content: "THUMBS_UP", createdAt: at, user: { login } })) } }
      : {}),
  };
}

const OPTIONS =
  "**What is being decided.** Which cache.\n\n**Options.**\n1. **Keep it.** Nothing changes.\n" +
  "2. **Drop it.** A rebuild\n   each night.\n3. **Ask.** Later.\n\n**Recommendation:** 1.\n\n" +
  "If nobody answers, option 1 stands.";

const a = "repo:alpha,seat:lead";
const b = "repo:beta,seat:lead";
const g = "repo:gamma,seat:runner";

export const OPEN = [
  issue(1, "Waiting, blocked, with options", `${a},S3`, { body: body({ text: OPTIONS, blocks: "the lead's release waits on it" }) }),
  issue(2, "Waiting, due soon, a development question", `${b},S2,tag:development`, {
    body: body({ deadline: "2026-11-21", extra: "**Term:** 9 days." }),
    created: "2026-11-12T08:00:00Z",
  }),
  issue(3, "S1 in a project outside the order", `${g},S1`, { body: body({ blocks: "the runner" }) }),
  issue(4, "Unfinished: no deadline", `${a},S4`, { body: body({ deadline: "" }) }),
  issue(5, "Unfinished: no severity", a, {}),
  issue(6, "Asked back by the owner", `${a},S4`, { comments: [C("owner", "which one?", "2026-11-11T08:00:00Z")] }),
  issue(7, "Settling: the owner answered", `${a},S4`, { comments: [C("owner", "A: go", "2026-11-20T11:50:00Z")] }),
  issue(8, "Notice: a collaborator answered", `${b},S3`, {
    comments: [C("carol", "**Answer:** yes, ship it.", "2026-11-19T10:00:00Z", "2026-11-19T10:05:00Z")],
  }),
  issue(9, "Contested: two answers", `${a},S3`, {
    comments: [C("alice", "**Answer:** keep it.", "2026-11-18T10:00:00Z"), C("bob", "**Answer:** drop it.", "2026-11-18T10:30:00Z")],
  }),
  issue(10, "Conflict: the secretary could not reconcile", `${b},S2`, {
    body: body({ text: OPTIONS }),
    comments: [
      C("alice", "**Answer:** keep it, rebuilt weekly.\n\nA rebuild costs an hour.", "2026-11-17T08:00:00Z"),
      C("bob", "**Answer:** drop it.\n\nThe reads go stale   within a day,\nso the cache lies.", "2026-11-17T08:10:00Z"),
      C(
        BOT,
        "**Conflict:** alice weighs the rebuild's cost, bob the stale reads: values, not facts.\n\nNeither answer " +
          "holds the other.\n\n**Options:**\n1. Keep it, rebuilt weekly.\n2. Drop it.\n\n" +
          "<!-- from:desk-o/secretary -->\n<!-- post:cf1 -->",
        "2026-11-17T08:30:00Z",
      ),
    ],
  }),
  issue(11, "Withdrawn", `${a},S4`, {
    comments: [C(BOT, "**Withdrawn:** moot: done elsewhere.\n\n<!-- from:alpha/lead -->", "2026-11-15T10:00:00Z")],
  }),
  issue(12, "Withdrawn, then retracted", `${a},S3`, {
    comments: [
      C(BOT, "**Withdrawn:** moot: wrong desk.\n\n<!-- from:alpha/lead -->", "2026-11-15T10:00:00Z"),
      C(BOT, "**Withdrawal retracted:** it is this desk after all.\n\n<!-- from:alpha/lead -->", "2026-11-15T11:00:00Z"),
    ],
  }),
  issue(13, "Your move", `${a},S3`, {
    comments: [
      C("owner", "A: do it", "2026-11-16T10:00:00Z"),
      C(BOT, "**Your move:** merge the pull request.\n\n<!-- from:alpha/lead -->", "2026-11-16T11:00:00Z"),
    ],
  }),
  issue(14, "Your move, then done", `${a},S3`, {
    comments: [
      C("owner", "A: do it", "2026-11-16T10:00:00Z"),
      C(BOT, "**Your move:** merge it.\n\n<!-- from:alpha/lead -->", "2026-11-16T11:00:00Z"),
      C(BOT, "**Done:** merged.\n\n<!-- from:alpha/lead -->", "2026-11-16T12:00:00Z"),
    ],
  }),
  issue(15, "A majority of three", `${b},S3`, {
    comments: [
      C("alice", "**Answer:** keep it.", "2026-11-18T09:00:00Z"),
      C("carol", "**Answer:** drop it.", "2026-11-18T09:10:00Z"),
      C("bob", "**Answer:** Keep  it.", "2026-11-18T09:20:00Z"),
    ],
  }),
  issue(16, "Reconciled by the secretary", `${a},S3`, {
    comments: [
      C("alice", "**Answer:** cache weekly.", "2026-11-18T09:00:00Z"),
      C("bob", "**Answer:** cache nightly.", "2026-11-18T09:10:00Z"),
      C(BOT, "**Reconciled:** superset of alice and bob: cache nightly, rebuilt weekly.\n\n<!-- from:desk-o/secretary -->", "2026-11-18T10:00:00Z"),
    ],
  }),
  issue(17, "A list answered for one item", `${b},S3`, {
    body: body({ text: "Two parts, an answer for each item.\n\n1. The cache.\n2. The index.\n\n<!-- form:items 2 -->" }),
    comments: [C("owner", "**Answer (item 1):** keep the cache.", "2026-11-19T09:00:00Z")],
  }),
  issue(18, "Misfiled: no repo or seat label", "S2"),
  issue(19, "A process question, floored", `${a},S4,tag:process`, { created: "2026-11-01T10:00:00Z" }),
  issue(20, "A habit question, old", `${b},S4,tag:habit`, { created: "2026-09-01T10:00:00Z", url: false }),
  issue(21, "Context from a repository, and a relayed note", `${a},S3`, {
    comments: [
      C(BOT, "Context from the alpha repository: the cache is 2 GB.\n\n<!-- from:desk-o/secretary -->\n<!-- post:c1 -->", "2026-11-19T08:00:00Z"),
      C(BOT, "I looked: nothing else uses it.\n\n<!-- relayed:note -->\n<!-- from:desk-o/secretary -->\n<!-- post:c2 -->", "2026-11-19T09:00:00Z"),
    ],
  }),
  issue(22, "Answered and taken", `${a},S3,taken`, {
    comments: [C("owner", "A: fine", "2026-11-19T07:00:00Z")],
    timeline: [{ __typename: "LabeledEvent", createdAt: "2026-11-19T07:20:00Z", label: { name: "taken" } }],
  }),
  issue(23, "A term and a carried ask", `${g},S3,tag:idea`, {
    body: body({ extra: "**Asked:** 2026-11-01. **Term:** 10 days." }),
  }),
  issue(24, "A child of the open retro", `${a},S2`, { parent: { number: 40, state: "OPEN" }, created: "2026-11-14T10:00:00Z" }),
  issue(25, "The asker replied, unmarked", `${b},S3`, {
    comments: [
      C("owner", "which branch?", "2026-11-12T08:00:00Z"),
      C(BOT, "main.\n\n<!-- from:beta/lead -->", "2026-11-12T09:00:00Z"),
    ],
  }),
  issue(26, "Asked back, relayed from the chat", `${g},S2`, {
    comments: [C(BOT, "**Asked back:** which runner, the old or the new?\n\n<!-- from:desk-o/secretary -->", "2026-11-19T10:00:00Z")],
  }),
  issue(27, "Waiting in beta", `${b},S3`, { body: body({ blocks: "the beta release waits on it", deadline: "2026-11-25" }) }),
  issue(28, "Waiting in alpha, free", `${a},S3`, { created: "2026-11-05T10:00:00Z" }),
  issue(29, "A fresh development question, where the tag moves its P", `${b},S2,tag:development`, {
    created: "2026-11-19T10:00:00Z",
  }),
  issue(40, "Retro: the cache week", "retro,repo:alpha,seat:lead", { body: "Findings.\n\n1. The cache.", subs: 3 }),
  issue(43, "A default that falls in the quiet hours across a clock change", `${g},S3`, {
    body: body({ extra: "**Asked:** 2026-10-15T03:00:00Z. **Term:** 10 days." }),
    created: "2026-10-15T03:00:00Z",
  }),
  issue(44, "Your move, ended by the person's own Done", `${a},S3`, {
    comments: [
      C("owner", "A: do it", "2026-11-16T10:00:00Z"),
      C(BOT, "**Your move:** buy the disk.\n\n<!-- from:alpha/lead -->", "2026-11-16T11:00:00Z"),
      C("owner", "**Done:** bought it, the **Answer:** words stay mine.", "2026-11-20T11:55:00Z"),
    ],
  }),
  issue(45, "Your move, retracted", `${a},S3`, {
    comments: [
      C("owner", "A: do it", "2026-11-16T10:00:00Z"),
      C(BOT, "**Your move:** restart it.\n\n<!-- from:alpha/lead -->", "2026-11-16T11:00:00Z"),
      C(BOT, "**Your move retracted:** posted in error.\n\n<!-- from:alpha/lead -->", "2026-11-16T12:00:00Z"),
      C(BOT, "**Done:** too late.\n\n<!-- from:alpha/lead -->", "2026-11-16T13:00:00Z"),
    ],
  }),
  issue(46, "Your move, the person's Done relayed by the secretary", `${b},S3`, {
    comments: [
      C(BOT, "**Your move:** sign the form.\n\n<!-- from:beta/lead -->", "2026-11-17T11:00:00Z"),
      C(BOT, "**Done:**\n\n<!-- from:desk-o/secretary -->", "2026-11-17T12:00:00Z"),
    ],
  }),
  issue(47, "Your move, a Done from someone who may not end it", `${b},S3`, {
    comments: [
      C(BOT, "**Your move:** call them.\n\n<!-- from:beta/lead -->", "2026-11-17T11:00:00Z"),
      C("carol", "**Done:** I called.", "2026-11-17T12:00:00Z"),
      C("owner", "the asker posts **Done:** once it sees the call", "2026-11-17T13:00:00Z"),
    ],
  }),
  issue(48, "A deadline with a reason, and one that does not read", `${a},S3`, {
    body: body({ deadline: "none (the form's own date is the deadline)" }),
  }),
  issue(49, "A deadline that does not read", `${a},S3`, { body: body({ deadline: "soon" }) }),
  issue(50, "A list with each item's default", `${b},S3`, {
    body: body({
      text:
        "A word for each item.\n\n**Options:**\n1. Keep the cache. Default: yes.\n2. Drop the index (default no).\n" +
        "3. Choose (a) one or (b) two, default change.\n4. Rename it, default yes, or maybe no.\n\n<!-- form:items 4 -->\n\n" +
        "If nobody answers, the defaults stand.",
    }),
  }),
  issue(51, "A desk-wide note through the forge", "inbox:note", {
    author: "owner",
    body: "**Kind:** note\n**From:** web, as owner\n\nThe desk is slow on Mondays.",
  }),
  issue(52, "A star from a collaborator", "inbox:star", {
    author: "carol",
    body: "**Kind:** star\n**Showing:** id=x a=sets b=hybrid\n**Star:** A\n\nThis one.",
  }),
  issue(53, "An order, relayed", "inbox:order", {
    author: "owner",
    body: "**Kind:** order\n\nalpha < beta",
    comments: [C(BOT, "Relayed.\n<!-- inbox:relayed 53 -->\n<!-- from:desk-o/secretary -->", "2026-11-19T10:00:00Z")],
  }),
  issue(54, "A routed question that also carries an inbox kind", `${a},S3,inbox:note`),
  issue(55, "Interview: the runner", "interview,repo:gamma,seat:runner,blocking", { body: "What the runner needs.", subs: 0 }),
  // for the stats (stats.py --json): a sitting of three relayed answers marked took, one of a single answer, a Your
  // move past its deadline a week and more, one with no deadline posted long ago, one with its asker exactly a week,
  // a Term of 0 days (which the stats read as the desk's term)
  issue(63, "Relayed in a sitting, recommended", `${a},S3`, {
    comments: [C(BOT, "**Answer:** 1\n<!-- took:recommended -->\n\n<!-- from:desk-o/secretary -->", "2026-11-19T20:00:00Z")],
  }),
  issue(64, "Relayed in a sitting, other", `${b},S3`, {
    comments: [C(BOT, "**Answer:** 2\n<!-- took:other -->\n\n<!-- from:desk-o/secretary -->", "2026-11-19T20:10:00Z")],
  }),
  issue(65, "Relayed in a sitting, recommended again", `${g},S3`, {
    comments: [C(BOT, "**Answer:** 1\n<!-- took:recommended -->\n\n<!-- from:desk-o/secretary -->", "2026-11-19T20:20:00Z")],
  }),
  issue(66, "Relayed alone, a sitting too short", `${a},S4`, {
    comments: [C(BOT, "**Answer:** 1\n<!-- took:recommended -->\n\n<!-- from:desk-o/secretary -->", "2026-11-19T22:00:00Z")],
  }),
  issue(67, "Your move, past its deadline", `${a},S3`, {
    body: body({ deadline: "2026-11-05" }),
    created: "2026-11-01T10:00:00Z",
    comments: [
      C("owner", "A: yes", "2026-11-02T10:00:00Z"),
      C(BOT, "**Your move:** renew the domain.\n\n<!-- from:alpha/lead -->", "2026-11-02T11:00:00Z"),
    ],
  }),
  issue(68, "Your move, no deadline, long standing", `${b},S3`, {
    created: "2026-10-30T10:00:00Z",
    comments: [
      C("owner", "A: ok", "2026-10-31T10:00:00Z"),
      C(BOT, "**Your move:** sign it.\n\n<!-- from:beta/lead -->", "2026-11-01T11:00:00Z"),
    ],
  }),
  issue(69, "Asked back exactly a week ago", `${a},S4`, { comments: [C("owner", "which?", "2026-11-13T12:00:00Z")] }),
  issue(70, "A Term of 0 days", `${b},S3`, { created: "2026-11-14T10:00:00Z", body: body({ extra: "**Term:** 0 days." }) }),
  // answer retractions (kit #1051): by the secretary, by a seat with no standing, by the relaying seat then answered
  // again in a later comment, after a Done, and an Asked field in prose (kit #1028)
  issue(71, "An answer retracted by the secretary", `${a},S3`, {
    comments: [
      C("owner", "A: keep it", "2026-11-18T10:00:00Z"),
      C(BOT, "**Answer retracted:** I spoke too soon.\n\n<!-- from:desk-o/secretary -->", "2026-11-18T12:00:00Z"),
    ],
  }),
  issue(72, "A retraction from a seat that did not relay the answer", `${b},S3`, {
    comments: [
      C(BOT, "**Answer:** drop it.\n\n<!-- from:beta/lead -->", "2026-11-18T10:00:00Z"),
      C(BOT, "**Answer retracted:** not mine to take back.\n\n<!-- from:alpha/lead -->", "2026-11-18T11:00:00Z"),
    ],
  }),
  issue(73, "Retracted by the relaying seat, then answered again", `${a},S3`, {
    comments: [
      C(BOT, "**Answer:** keep it.\n\n<!-- from:alpha/lead -->", "2026-11-17T10:00:00Z"),
      C(BOT, "**Answer retracted:** wrong question.\n**Answer:** drop it.\n\n<!-- from:alpha/lead -->", "2026-11-17T11:00:00Z"),
    ],
  }),
  issue(74, "Your move ended, then the answer retracted", `${b},S3`, {
    comments: [
      C("owner", "A: yes", "2026-11-15T10:00:00Z"),
      C(BOT, "**Your move:** sign it.\n\n<!-- from:beta/lead -->", "2026-11-15T11:00:00Z"),
      C(BOT, "**Done:** signed.\n\n<!-- from:beta/lead -->", "2026-11-15T12:00:00Z"),
      C(BOT, "**Answer retracted:** not yet.\n\n<!-- from:desk-o/secretary -->", "2026-11-15T13:00:00Z"),
    ],
  }),
  issue(75, "Asked in prose, not a date", `${g},S4`, {
    created: "2026-11-16T10:00:00Z",
    body: body({ extra: "**Asked:** some time last week." }),
  }),
  issue(77, "Written with CRLF line ends", `${g},S4`, {
    body: "Pick one.\r\n\r\n1. Keep.\r\n2. Drop.\r\n\r\nIf nobody answers, 1 stands.\r\n\r\nMore after the default.\r\n\r\n**From:** the kit. **Blocks:** nothing. **Deadline:** none.",
  }),
  // kit v0.1.378: a seat's post of only Upstream lines is no reply to the owner's question; one with a word more is;
  // an Upstream line whose link is no tracker's is no event, and does not end the field before it
  issue(78, "Asked back, then a post recorded upstream", `${a},S4`, {
    comments: [
      C("owner", "which upstream?", "2026-11-18T08:00:00Z"),
      C(BOT, "**Upstream:** https://github.com/ex/tool/issues/12#issuecomment-345 \n\n<!-- from:alpha/lead -->", "2026-11-18T09:00:00Z"),
      C(BOT, "**Upstream:** https://gitlab.com/grp/sub/proj/-/merge_requests/3", "2026-11-18T09:30:00Z"),
    ],
  }),
  issue(79, "Asked back, then upstream with a word more", `${g},S4`, {
    comments: [
      C("owner", "where?", "2026-11-18T08:00:00Z"),
      C(BOT, "**Upstream:** https://codeberg.org/ex/tool/pulls/7\n**Update:** filed there. **Upstream:** https://example.org/x/1", "2026-11-18T09:00:00Z"),
      C(BOT, "**Upstream:** https://github.com/../x/issues/1", "2026-11-18T09:10:00Z"),
    ],
  }),
  issue(56, "The retro's third child, blocking", `${a},S2`, {
    body: body({ blocks: "the lead's next release waits on it" }),
    parent: { number: 40, state: "OPEN" },
  }),
  // kit v0.1.408: a question held from the person (hidden, counted apart under its epic), one released (its term runs
  // from the release, not its Asked date), and a Blocks field that names what waits before "nothing else waits" (#1617)
  issue(80, "Held from the person, under the open retro", `${a},S3,held`, {
    parent: { number: 40, state: "OPEN" },
    timeline: [{ __typename: "LabeledEvent", createdAt: CREATED, label: { name: "held" } }],
  }),
  issue(81, "Released from a hold", `${b},S3`, {
    body: body({ extra: "**Asked:** 2026-11-01." }),
    timeline: [
      { __typename: "LabeledEvent", createdAt: CREATED, label: { name: "held" } },
      { __typename: "UnlabeledEvent", createdAt: "2026-11-15T09:00:00Z", label: { name: "held" } },
    ],
  }),
  issue(82, "Names what waits, then nothing else", `${g},S3`, {
    body: body({ blocks: "the fix for the build (nothing else waits on it)" }),
  }),
  // kit v0.1.413: an unfinished question with a near term is no default this week; a mirror is no question
  issue(83, "Unfinished, its term near its end", `${a},S4`, { body: body({ deadline: "" }), created: "2026-10-22T10:00:00Z" }),
  issue(84, "A plan's mirror", `${a},S3,mirror`, {}),
];

// inbox submissions as comments on open questions: a context request, a note under a receipt from the wrong
// secretary, a malformed tag
(OPEN.find((i) => i["number"] === 28)!["comments"] as { nodes: Comment[] }).nodes.push(
  CU(28, 901, "owner", "<!-- inbox:context -->\n**Kind:** context\n**Issue:** #28\n**From:** web, as owner\n\nWhat does it cost?", "2026-11-20T09:00:00Z"),
);
(OPEN.find((i) => i["number"] === 27)!["comments"] as { nodes: Comment[] }).nodes.push(
  CU(27, 902, "carol", "<!-- inbox:note -->\n**Kind:** note\n**Issue:** #27\n\nLater, please.", "2026-11-20T09:10:00Z"),
  C(BOT, "Noted.\n<!-- inbox:relayed issuecomment-902 -->\n<!-- from:desk-x/secretary -->", "2026-11-20T09:20:00Z"),
);
(OPEN.find((i) => i["number"] === 6)!["comments"] as { nodes: Comment[] }).nodes.push(
  CU(6, 903, "owner", "<!-- inbox -->\n**Kind:** note\n**Issue:** #6\n\nHm.", "2026-11-20T09:30:00Z"),
);

export const CLOSED = [
  // first, so the stats' split must sort by count: one withdrawn moot before the answered ones
  issue(59, "Withdrawn, moot", `${a},S4,closed:withdrawn`, {
    comments: [C(BOT, "**Withdrawn:** moot: done elsewhere.\n\n<!-- from:alpha/lead -->", "2026-11-16T10:00:00Z")],
    closedAt: "2026-11-16T10:10:00Z",
  }),
  issue(76, "Closed as answered, its answer retracted", `${a},S3,closed:answered`, {
    comments: [
      C("owner", "A: yes", "2026-11-14T10:00:00Z"),
      C(BOT, "**Answer retracted:** wrong issue.\n\n<!-- from:desk-o/secretary -->", "2026-11-14T10:20:00Z"),
    ],
    closedAt: "2026-11-14T10:30:00Z",
  }),
  issue(30, "Closed, answered, stamped", `${a},S3,closed:answered`, {
    comments: [C("owner", "A: yes", "2026-11-14T10:00:00Z")],
    closedAt: "2026-11-14T10:30:00Z",
    reactions: [
      ["owner", "2026-11-15T08:00:00Z"],
      ["owner", "2026-11-14T11:00:00Z"],
      ["carol", "2026-11-14T09:00:00Z"],
    ],
  }),
  issue(31, "Closed child of the retro", `${a},S3,closed:answered`, {
    comments: [C("owner", "A: done", "2026-11-13T10:00:00Z")],
    closedAt: "2026-11-13T10:30:00Z",
    parent: { number: 40, state: "OPEN" },
  }),
  issue(32, "Closed, then a late answer", `${b},S3,closed:default`, {
    closedAt: "2026-11-18T10:00:00Z",
    comments: [C("carol", "**Answer:** actually, no.", "2026-11-18T10:20:00Z")],
    updated: "2026-11-18T10:20:00Z",
  }),
  issue(33, "Closed long ago, stamped", `${a},S4,closed:answered`, {
    created: "2026-09-01T10:00:00Z",
    comments: [C(BOT, "**Asked back:** which one?", "2026-09-01T12:00:00Z"), C("owner", "A: ok", "2026-09-02T10:00:00Z")],
    closedAt: "2026-09-03T10:00:00Z",
    reactions: [["owner", "2026-09-04T08:00:00Z"]],
  }),
  issue(34, "Withdrawn, then decided", `${a},S4,closed:withdrawn`, {
    comments: [
      C(BOT, "**Withdrawn:** moot: superseded.\n\n<!-- from:alpha/lead -->", "2026-11-15T10:00:00Z"),
      C("owner", "A: keep it anyway", "2026-11-15T12:00:00Z"),
    ],
    closedAt: "2026-11-15T11:00:00Z",
    updated: "2026-11-15T12:00:00Z",
  }),
  issue(41, "Dream: a faster desk", "dream,repo:beta,seat:lead", { closedAt: "2026-11-12T10:00:00Z", subs: null }),
  issue(42, "Retro: an old week", "retro,repo:alpha,seat:lead", { closedAt: "2026-10-01T10:00:00Z", subs: 0 }),
  issue(57, "A note through the forge, closed", "inbox:note", {
    author: "owner",
    body: "**Kind:** note\n\nDone with it.",
    closedAt: "2026-11-19T10:00:00Z",
  }),
  issue(58, "Closed, with a context request that came too late", `${a},S3,closed:answered`, {
    comments: [
      C("owner", "A: yes", "2026-11-14T10:00:00Z"),
      CU(58, 904, "owner", "<!-- inbox:context -->\n**Kind:** context\n**Issue:** #58\n\nWhy?", "2026-11-15T10:00:00Z"),
    ],
    closedAt: "2026-11-14T10:30:00Z",
    updated: "2026-11-15T10:00:00Z",
  }),
  issue(60, "Withdrawn, then the withdrawal retracted", `${b},S3,closed:withdrawn`, {
    comments: [
      C(BOT, "**Withdrawn:** moot: wrong premise.\n\n<!-- from:beta/lead -->", "2026-11-16T10:00:00Z"),
      C(BOT, "**Withdrawal retracted:** it still matters.\n\n<!-- from:beta/lead -->", "2026-11-16T12:00:00Z"),
    ],
    closedAt: "2026-11-16T10:10:00Z",
    updated: "2026-11-16T12:00:00Z",
  }),
  issue(61, "Closed by hand", `${a},S4`, { closedAt: "2026-11-17T09:00:00Z" }),
  issue(62, "Closed for a reason the kit does not name", `${g},S4,closed:superseded`, { closedAt: "2026-11-17T10:00:00Z" }),
];

const PERSON = `[desk]
contract = 2
issues = "o/desk"
template = "2.20"

[person]
owner = "owner"
timezone = "Europe/Berlin"
quiet_start = "22:00"
quiet_end = "07:00"

[timers]
settle_minutes = 15
veto_hours = 48
term_days = 30

[priority]
formula = "sets"

[order]
revisit = "weekly:mon"
`;

const REPOS = `[repo.alpha]
remote = "o/alpha"

[repo.beta]
remote = "o/beta"
overlay = true

[repo.gamma]
remote = "o/gamma"

[repo.orgdesk]
desk = true
path = "../org-desk"
`;

/** order.toml's history, oldest first: (chain, revisited, committer date). No date in UTC: git from 2.4x writes a UTC
 * committer date as `Z` in `%cI`, older git as `+00:00`, and the kit passes it on as written; an offset reads alike on both. */
const ORDERS: [string, string, string][] = [
  ["alpha < beta", "2026-11-01", "2026-11-01T13:00:00+01:00"],
  ["beta > alpha", "2026-11-02", "2026-11-02T12:00:00+01:00"],
  ["alpha = gamma < beta", "2026-11-09", "2026-11-09T14:00:00+02:00"],
  ["alpha < beta", "2026-11-16", "2026-11-16T07:00:00-05:00"],
];

const TRIAL = [
  [
    "id",
    "shown_at",
    "a",
    "b",
    "place",
    "first",
    "a_question",
    "b_question",
    "verdict",
    "remark",
    "prefers",
    "category",
  ],
  [
    "20261118-w-sets-hybrid-1-27",
    "2026-11-18T10:00Z",
    "sets",
    "hybrid",
    "1",
    "hybrid",
    "#1",
    "#27",
    "sets",
    "A* = ok, B = later",
    "sets:#1,points:#27,relative:#27,hybrid:#27",
    "blocking",
  ],
  [
    "20261119-w-sets-hybrid-7-1",
    "2026-11-19T10:00Z",
    "sets",
    "hybrid",
    "1",
    "sets",
    "#7",
    "#1",
    "",
    "",
    "sets:#7,points:#7,relative:#1,hybrid:#1",
    "blocking",
  ],
];

const INBOX: Record<string, string> = {
  "7-answer-a1b2.md": "**Kind:** answer **Issue:** #7 **From:** web, as carol.\n**Written:** 2026-11-20T11:00Z.\n\nYes, go.\n",
  "trial-star-1.md":
    "**Kind:** star\n**Showing:** id=20261119-w-points-relative-2-19 shown_at=2026-11-19T09:00Z a=points b=relative " +
    "place=1 first=points a_question=#2 b_question=#19\n**Star:** A.\n\nThe due one first.\n",
  "note-desk.md": "**Kind:** note\n",
  "bad.md": "**Kind:** wish\n\nSomething.\n\n**Stuck:** the kind is unknown\n",
  ".writing-tmp": "**Kind:** answer\n",
};

function page(nodes: unknown[]): string {
  return JSON.stringify({ data: { repository: { issues: { pageInfo: { hasNextPage: false, endCursor: null }, nodes } } } });
}

/** Writes DIR/desk (the desk's folder, a git repository with order.toml's history) and DIR/gh (the fake gh's files). */
export function writeFixture(dir: string): { desk: string; gh: string } {
  const desk = join(dir, "desk");
  const gh = join(dir, "gh");
  mkdirSync(join(desk, "inbox"), { recursive: true });
  mkdirSync(gh, { recursive: true });
  writeFileSync(join(gh, "graphql.json"), page(OPEN));
  writeFileSync(join(gh, "graphql-closed.json"), page(CLOSED));
  writeFileSync(join(desk, "person.toml"), PERSON);
  writeFileSync(join(desk, "repos.toml"), REPOS);
  writeFileSync(join(desk, ".blueprints.toml"), '[repo]\nid = "desk-o"\n');
  writeFileSync(join(desk, "trial.tsv"), TRIAL.map((r) => r.join("\t")).join("\n") + "\n");
  for (const [name, text] of Object.entries(INBOX)) writeFileSync(join(desk, "inbox", name), text);
  const git = (args: string[], env: Record<string, string> = {}) =>
    execFileSync("git", ["-C", desk, "-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...args], {
      env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null", ...env },
      stdio: "pipe",
    });
  git(["init", "-q", "-b", "main"]);
  for (const [i, [chain, revisited, at]] of ORDERS.entries()) {
    writeFileSync(join(desk, "order.toml"), `[order]\nchain = "${chain}"\nrevisited = "${revisited}"\n`);
    git(["add", "order.toml"]);
    git(["commit", "-q", "-m", `order ${i}`], { GIT_AUTHOR_DATE: at, GIT_COMMITTER_DATE: at });
  }
  return { desk, gh };
}
