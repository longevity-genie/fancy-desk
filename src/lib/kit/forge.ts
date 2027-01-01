/**
 * The desk on GitHub issues (classes/desk/forge.py and drivers/github/issues.py): one issue, as the forge's GraphQL
 * API returns it, read into a Question; the epics told apart; a read the forge cut refused; and the queries, the same
 * the kit sends, run from the browser with the person's token.
 *
 * Ported from agent-seat-blueprints (MIT License, Copyright (c) 2026 winternewt); see docs/KIT_PORT.md.
 */

import {
  asEvents,
  EVENT_KEYS,
  FIELD_RE,
  finish,
  itemsOf,
  lineEvents,
  parseWhen,
  Question,
  readCount,
  settleMajorities,
  type Event,
} from "./deskfile";
import { PyValueError, rstrip, splitlines, squash, strip } from "./py";
import { readConfig } from "./toml";

/** An issue node as the kit's page query reads it (drivers/github/issues.py, NODE). */
export interface IssueNode {
  id?: string;
  number: number;
  title: string;
  body?: string | null;
  url?: string;
  state?: string;
  createdAt: string;
  updatedAt?: string;
  closedAt?: string | null;
  stateReason?: string | null;
  parent?: { number: number; state?: string | undefined; labels?: { nodes: { name: string }[] } | null } | null;
  subIssuesSummary?: { total: number } | null;
  author?: { login: string } | null;
  labels: { pageInfo?: PageInfo; nodes: { name: string }[] };
  comments: { pageInfo?: PageInfo; nodes: CommentNode[] };
  timelineItems: { pageInfo?: PageInfo; nodes: TimelineNode[] };
  reactions?: { nodes: ReactionNode[] };
}
export interface PageInfo {
  hasNextPage: boolean;
  endCursor: string | null;
}
export interface CommentNode {
  id?: string;
  url?: string;
  viewerDidAuthor?: boolean;
  author?: { login: string } | null;
  body?: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface TimelineNode {
  __typename: string;
  createdAt?: string;
  label?: { name: string } | null;
}
export interface ReactionNode {
  content: string;
  createdAt: string;
  user?: { login: string } | null;
}

export class ForgeError extends Error {
  status: number | null;
  display: string; // keeps command arguments, paths and the forge's raw reply out of status lines
  constructor(text: string, status: number | null = null) {
    super(text);
    this.status = status;
    if (status !== null) this.display = `forge request failed (HTTP ${status})`;
    else if (text.includes("gh: not logged in")) this.display = "gh is not logged in";
    else this.display = "forge request failed";
  }
}

const READS = [
  "reconciled",
  "conflict",
  "answer",
  "revised",
  "answered by",
  "answer retracted",
  "withdrawn",
  "withdrawal retracted",
  "reply",
  "your move",
  "your move retracted",
  "done",
  "asked back",
  "taken",
  "update",
  "upstream",
  "closed",
];
const OWNER_ANSWER = /^\s*(?:A|Answer)\s*:\s*([\s\S]+)$/i;
const TOOK = /<!-- took:(recommended|other) -->/;
export const FROM = /<!-- from:([a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*) -->\s*(?:<!-- post:[0-9a-f]+ -->\s*)?$/i;
const RELAYED_NOTE = /<!-- relayed:note -->\s*(?:<!-- from:[^>]*-->\s*)?(?:<!-- post:[0-9a-f]+ -->\s*)?$/i;
const BOT = ["github-actions", "github-actions[bot]"];
export const EPIC_KINDS = ["retro", "dream", "interview", "build"];
const DONE_OPENS = /^\s*\*\*Done:\*\*/;
export const INBOX_LABEL = "inbox:pending";
/** An inbox receipt's marker line (drivers/github/issues.py INBOX_RECEIPT), matched against one line. */
const INBOX_RECEIPT = /^<!-- inbox:relayed (issuecomment-[1-9]\d*|[1-9]\d*) -->\r?$/;

/** The inbox kinds an issue's labels name, inbox:pending aside (forge.inbox_labels). */
export function inboxLabels(issue: { labels: { nodes: { name: string }[] } }): string[] {
  return issue.labels.nodes
    .filter((l) => l.name.startsWith("inbox:") && l.name !== INBOX_LABEL)
    .map((l) => l.name.slice(6));
}

/** Whether an issue carries a question's routing (forge.routed_issue). */
export function routedIssue(issue: { labels: { nodes: { name: string }[] } }): boolean {
  return issue.labels.nodes.some((l) => l.name.startsWith("repo:") || l.name.startsWith("seat:"));
}

/** A desk inbox header on a comment's first line, a malformed tag included (issues.inbox_comment). */
export function inboxComment(body: string): boolean {
  const nl = body.indexOf("\n");
  const first = rstrip(nl === -1 ? body : body.slice(0, nl), "\r");
  const close = first.indexOf("-->");
  return /^<!--[ \t]*inbox\b/.test(first) && !(close === -1 ? "" : first.slice(close + 3)).trim();
}

/**
 * A bot receipt's target and whether its sender is the desk's secretary (forge.relay_target): [target, true] verified,
 * [target, null] when the secretary is unknown, null when the comment is no receipt.
 */
export function relayTarget(comment: CommentNode, secretary: string | null): [string, boolean | null] | null {
  if (!BOT.includes((comment.author?.login ?? "").toLowerCase())) return null;
  const body = comment.body ?? "";
  const sender = FROM.exec(body);
  if (!sender) return null;
  const before = body.slice(0, sender.index);
  if (!before.endsWith("\n")) return null;
  const trimmed = rstrip(before, "\r\n");
  const marker = INBOX_RECEIPT.exec(trimmed.slice(trimmed.lastIndexOf("\n") + 1));
  if (!marker || !sender[1]!.endsWith("/secretary")) return null;
  if (secretary === null) return [marker[1]!, null];
  return sender[1] === secretary ? [marker[1]!, true] : null;
}

/** The desk's own secretary, `<its [repo] id>/secretary`, from the text of its .blueprints.toml (forge.secretary_of). */
export function secretaryOf(blueprints: string | null): string | null {
  if (!blueprints) return null;
  try {
    const rid = readConfig(blueprints)["repo"]?.["id"];
    return typeof rid === "string" && /^[a-z0-9][a-z0-9-]*$/.test(rid) ? `${rid}/secretary` : null;
  } catch (e) {
    if (e instanceof PyValueError) return null;
    throw e;
  }
}

/** Only the seat that relayed the standing answer, or this desk's secretary, takes it back (forge.may_retract_answer). */
export function mayRetractAnswer(q: Question, sender: string, secretary: string | null): boolean {
  if (!sender || q.answerPoster === null) return false;
  if (sender === q.answerPoster) return true;
  if (!sender.endsWith("/secretary")) return false;
  if (secretary === null) throw new ForgeError("cannot verify the desk's secretary for an answer retraction");
  return sender === secretary;
}

/** The questions among NODES: epics into EPICS, every issue with an inbox kind or comment into INBOX (forge.question_nodes). */
export function questionNodes(nodes: IssueNode[], epics?: IssueNode[], inbox?: IssueNode[]): IssueNode[] {
  const out: IssueNode[] = [];
  // a mirror is no question of the desk (kit v0.1.413)
  for (const i of nodes.filter((n) => !n.labels.nodes.some((l) => l.name === "mirror"))) {
    const kinds = inboxLabels(i);
    if (inbox !== undefined && (kinds.length || i.comments.nodes.some((c) => inboxComment(c.body ?? "")))) inbox.push(i);
    if (kinds.length && !routedIssue(i)) continue;
    if (epicKind(i)) {
      epics?.push(i);
      continue;
    }
    out.push(i);
  }
  return out;
}

export function epicKind(issue: { labels?: { nodes: { name: string }[] } | null } | null | undefined): string {
  const names = new Set((issue?.labels?.nodes ?? []).map((l) => String(l.name ?? "")));
  return EPIC_KINDS.find((k) => names.has(k)) ?? "";
}

export function epicOf(issue: IssueNode): number | null {
  const parent = issue.parent ?? null;
  return parent && epicKind(parent) ? Number(parent.number) : null;
}

/** NODES as read, or ForgeError when the forge's answer came back cut (forge.cut, kit #489). */
export function cut(nodes: IssueNode[]): IssueNode[] {
  for (const n of nodes) {
    const tl = n.timelineItems ?? { nodes: [] };
    if (tl.pageInfo?.hasNextPage || !(n.labels?.nodes ?? []).some((l) => l.name === "taken")) continue;
    if (!(tl.nodes ?? []).some((e) => e.__typename === "LabeledEvent" && e.label?.name === "taken")) {
      throw new ForgeError(
        `the forge's answer came back cut: #${n.number} carries the label taken with no event of it; nothing kept, ` +
          "read again at the next poll (#489)",
      );
    }
  }
  return nodes;
}

/**
 * The issues of both states with each parent's labels and state filled in from the other issues read, as the kit's
 * kept copy serves them (forge.serve); the epics apart.
 */
/** The newest reading of each issue across both states, a move between the two reads kept once (forge.copy_nodes,
 *  kit v0.8.37); a pair whose times cannot be ordered is dropped as unknown, its children keeping only the parent's
 *  number. Then each parent's labels and state filled from the reading kept. */
export function withParents(open: IssueNode[], closed: IssueNode[]): { open: IssueNode[]; closed: IssueNode[] } {
  const seen = new Map<number, IssueNode[]>();
  for (const n of [...open, ...closed]) seen.set(n.number, [...(seen.get(n.number) ?? []), n]);
  const every = new Map<number, IssueNode>();
  const unknown = new Set<number>();
  for (const [k, ns] of seen) {
    if (ns.length < 2) {
      every.set(k, ns[0]!);
      continue;
    }
    const times = ns.map((n) => {
      try {
        return n.updatedAt ? parseWhen(n.updatedAt) : NaN;
      } catch {
        return NaN;
      }
    });
    if (times.some((t) => !Number.isFinite(t))) {
      unknown.add(k);
      continue;
    }
    let best = 0;
    for (let i = 1; i < ns.length; i++) if (times[i]! > times[best]!) best = i;
    every.set(k, ns[best]!);
  }
  const fill = (n: IssueNode): IssueNode => {
    const p = n.parent;
    if (!p) return n;
    if (unknown.has(Number(p.number))) return { ...n, parent: { number: p.number } };
    if (!("labels" in p) && every.has(Number(p.number))) {
      const up = every.get(Number(p.number))!;
      return { ...n, parent: { ...p, state: up.state || p.state, labels: up.labels } };
    }
    return n;
  };
  const kept = (n: IssueNode) => every.get(n.number) === n;
  return { open: open.filter(kept).map(fill), closed: closed.filter(kept).map(fill) };
}

function short(text: string, width = 60): string {
  if (text.length <= width) return text;
  const head = text.slice(0, width);
  const sp = head.lastIndexOf(" ");
  return (sp === -1 ? head : head.slice(0, sp)) + "…";
}

/** One issue as a Question (forge.to_question). */
/** A question's repo and seat from its labels, the last of each standing (forge.question_route). */
export function questionRoute(labels: Iterable<string>): { repo?: string; seat?: string } {
  const route: { repo?: string; seat?: string } = {};
  for (const label of labels) {
    const i = label.indexOf(":");
    const key = i === -1 ? label : label.slice(0, i);
    const value = i === -1 ? "" : label.slice(i + 1);
    if ((key === "repo" || key === "seat") && value) route[key] = value;
  }
  return route;
}

/**
 * One issue as a Question (forge.to_question). SECRETARY is the desk's own secretary (secretaryOf), null when it cannot
 * be read: a Done it relays is then no Done of the person's, and an inbox receipt stays unverified.
 */
export function toQuestion(issue: IssueNode, owner: string, secretary: string | null = null): Question {
  const n = issue.number;
  const labels = issue.labels.nodes.map((l) => l.name);
  const q = new Question(`#${n}`, {
    title: issue.title.trim(),
    handle: `#${n}`,
    raw: issue as never,
    owner,
    held: labels.includes("held"),
    ...questionRoute(labels),
  });
  for (const lab of labels) {
    const i = lab.indexOf(":");
    const key = i === -1 ? lab : lab.slice(0, i);
    const val = i === -1 ? "" : lab.slice(i + 1);
    if (key === "tag" && val) q.fields["tag"] = val;
    else if (/^S[1-4]$/.test(lab)) q.fields["severity"] = lab;
  }
  for (const line of splitlines(issue.body ?? "")) {
    for (const f of line.matchAll(FIELD_RE())) {
      const key = f[1]!.trim().toLowerCase();
      const val = strip(rstrip(f[2]!.trim(), "."));
      if (!EVENT_KEYS.includes(key) && key !== "severity" && key !== "tag") q.fields[key] = val;
    }
  }
  try {
    // a carried question keeps its first ask; prose under an Asked label is no date, so the creation time stands (#1028)
    parseWhen(q.fields["asked"] ?? "");
  } catch (e) {
    if (!(e instanceof PyValueError)) throw e;
    q.fields["asked"] = issue.createdAt;
  }
  readCount(q, issue.body ?? "");

  const lower = owner.toLowerCase();
  const asker = q.repo && q.seat ? `${q.repo}/${q.seat}` : "";
  const filer = (issue.author?.login ?? "").toLowerCase(); // who filed it: the asker, from another side
  const timed: [number, string, string][] = [];
  const remarks: [number, string][] = [];
  let lastOther: number | null = null;
  let askedBack = "";
  const noted = new Set<number>();
  const answerer = new Map<string, string>();
  for (const c of issue.comments.nodes) {
    const author = c.author?.login ?? "";
    const t = parseWhen(c.createdAt);
    const edited = parseWhen(c.updatedAt);
    const body = c.body ?? "";
    if (inboxComment(body) || relayTarget(c, secretary)) {
      q.comments.push([t, edited, author, body, "comment", ""]);
      continue;
    }
    let lines: Event[] = [];
    const m = OWNER_ANSWER.exec(body);
    const own = author.toLowerCase() === lower && m !== null && !body.includes("**Answer:**");
    if (own) lines.push(["answer", squash(m[1]!)]);
    else {
      for (const line of splitlines(body)) {
        lines.push(...asEvents(lineEvents(line).filter(([k]) => EVENT_KEYS.includes(k) && k !== "closed")));
      }
    }
    const relayed = /^\s*\*\*Asked back:\*\*/.test(body);
    if (relayed) lines = [];
    const relay = FROM.exec(body);
    const tag = relay ? relay[1]!.toLowerCase() : "";
    if (!relayed && !own && DONE_OPENS.test(body)) {
      // one Done, its words whole (L206): no line inside them
      const words = body.replace(/\s*\*\*Done:\*\*/, "").replace(/<!--[\s\S]*?-->/g, "");
      lines = [["done", strip(rstrip(squash(words), "."))]];
    } else {
      lines = lines.filter(([k]) => k !== "done"); // a Done is a comment that opens with it
    }
    let person = false; // whether this comment's Done is the person's own (L206)
    if (lines.some(([k]) => k === "done")) {
      const bot = BOT.includes(author.toLowerCase());
      person =
        DONE_OPENS.test(body) &&
        (author.toLowerCase() === lower ||
          (bot && Boolean(tag) && tag !== asker.toLowerCase() && tag.endsWith("/secretary") && tag === secretary));
      const askers =
        (bot && (!tag || tag === asker.toLowerCase())) ||
        (Boolean(filer) && author.toLowerCase() === filer && !BOT.includes(filer) && filer !== lower);
      if (!(person || askers)) lines = lines.filter(([k]) => k !== "done");
    }
    // retractions checked against the answer standing at that line, a second relay through the same bot included
    const poster = BOT.includes(author.toLowerCase()) ? tag : "";
    lines = lines.filter(([k]) => {
      if (k === "answer retracted") {
        if (!mayRetractAnswer(q, poster, secretary)) return false;
        q.answerPoster = null;
      } else if (k === "answer" || k === "revised" || (k === "answered by" && q.answerPoster === null)) {
        q.answerPoster = poster;
      }
      return true;
    });
    const note = !lines.length && author.toLowerCase() !== lower && RELAYED_NOTE.test(body);
    // a post recording only outside posts is no one's word on the question: it keeps its state (kit v0.1.378)
    const upstreamOnly = lines.length > 0 && lines.every(([k]) => k === "upstream");
    if (relayed || note || (author.toLowerCase() === lower && !lines.length)) {
      const text = body.replace(/^\s*\*\*Asked back:\*\*/, "").replace(/<!--[\s\S]*?-->/g, "");
      remarks.push([t, squash(text)]);
      askedBack = remarks[remarks.length - 1]![1];
      if (note) noted.add(t);
      else timed.push([t, "asked back", askedBack]);
    } else {
      const sender = FROM.exec(body);
      const othersNote = !lines.length && asker && sender !== null && sender[1]!.toLowerCase() !== asker.toLowerCase();
      if (author.toLowerCase() !== lower && !upstreamOnly && !othersNote) {
        lastOther = t;
        if (askedBack && !lines.some(([k]) => k === "reply" || k === "answer" || k === "withdrawn")) {
          lines.push(["reply", short(askedBack)]);
        }
        askedBack = "";
      }
    }
    if (
      !BOT.includes(author.toLowerCase()) &&
      author.toLowerCase() !== lower &&
      !relayed &&
      !lines.some(([k]) => k === "answered by")
    ) {
      lines = lines.flatMap(([k, v]): Event[] =>
        k === "answer" || k === "revised" ? [[k, v], ["answered by", author]] : [[k, v]],
      );
    }
    const by = lines.find(([k]) => k === "answered by")?.[1] || owner;
    if (lines.some(([k]) => k === "conflict")) q.conflictPost = [t, body];
    if (person) for (const [k, v] of lines) if (k === "done") q.personDone.add(`${t}\u0000${v}`);
    const keys: string[] = [];
    for (const line of lines) {
      let [k] = line;
      const v = line[1];
      if (k === "answer retracted") {
        answerer.clear();
        q.voices = [];
        keys.length = 0; // a later answer in the same comment starts the next decision
      }
      if (k === "answer") {
        q.answerLog.push([t, own, by.toLowerCase() === lower]);
        const took = TOOK.exec(body);
        if (took && !own) q.took.push([t, took[1]!]);
        const items = itemsOf(v);
        const gs: (number | null)[] = items.size ? [...items] : [null];
        const key = (who: string, g: number | null) => `${who}\u0000${g ?? ""}`;
        const anyItem = (g: number | null) => [...answerer.keys()].some((x) => x.split("\u0000")[1] === String(g ?? ""));
        if (
          gs.some((g) => answerer.has(key(by.toLowerCase(), g))) ||
          (by.toLowerCase() === lower && (!gs.includes(null) ? gs.some((g) => anyItem(g)) : answerer.size > 0))
        ) {
          k = "revised";
        }
        for (const g of gs) answerer.set(key(by.toLowerCase(), g), v);
      }
      keys.push(k);
      timed.push([t, k, v]);
      if (["answer", "revised", "withdrawn", "withdrawal retracted", "answered by", "done"].includes(k)) {
        q.changed = Math.max(q.changed ?? t, edited > t ? edited : t);
      }
    }
    if (keys.some((k) => k === "answer" || k === "revised") && !keys.includes("reconciled")) q.voices.push([t, by, body]);
    const sender = FROM.exec(body);
    let readsAs: string;
    if (relayed) readsAs = "asked back";
    else if (note) readsAs = "note";
    else if (author.toLowerCase() === lower && !lines.length) readsAs = "remark";
    else if (keys.length) readsAs = READS.find((k) => keys.includes(k))!;
    else if (sender && asker && sender[1]!.toLowerCase() !== asker.toLowerCase()) readsAs = "note";
    else readsAs = "comment";
    q.comments.push([t, edited, author, body, readsAs, sender ? sender[1]! : ""]);
  }
  for (const e of issue.timelineItems.nodes) {
    if (e.label?.name === "held") {
      if (e.__typename === "UnlabeledEvent") q.released = parseWhen(e.createdAt!);
      else if (e.__typename === "LabeledEvent") q.heldSince = parseWhen(e.createdAt!);
    }
    if (e.label?.name === "taken" && e.__typename === "LabeledEvent") {
      timed.push([parseWhen(e.createdAt!), "taken", e.createdAt!.slice(0, 10)]);
    }
  }
  if (issue.closedAt) {
    const reason = labels.find((l) => l.startsWith("closed:"))?.split(":").slice(1).join(":") || "by hand";
    timed.push([parseWhen(issue.closedAt), "closed", `${reason}, ${issue.closedAt}`]);
  }
  timed.sort((a, b) => a[0] - b[0]);
  q.remarks = remarks.filter(([t]) => lastOther === null || t > lastOther);
  q.events = timed.map(([, k, v]) => [k, v]);
  q.times = timed.map(([t]) => t);
  q.applyAnswerRetraction();
  settleMajorities(q);
  if (q.answered()) q.remarks = q.remarks.filter(([t]) => !noted.has(t));
  q.closed = Boolean(issue.closedAt);
  finish(q);
  return q;
}

// --- reading the forge from the browser: the kit's own queries -----------------------------------------------------

const PAGE = 25; // issues per page of a whole read: at 50 the forge cut nested lists on a large desk without a word (kit v0.8.45)
const COMMENTS = 100;
const COMMENT = "id url author { login } viewerDidAuthor body createdAt updatedAt";
const EVENT = `__typename
            ... on LabeledEvent { createdAt label { name } }
            ... on UnlabeledEvent { createdAt label { name } }
            ... on ClosedEvent { createdAt }
            ... on ReopenedEvent { createdAt }`;
const NODE = `id number title body url state createdAt updatedAt closedAt stateReason author { login }
        parent { number state repository { nameWithOwner } } subIssuesSummary { total }
        labels(first: 40) { pageInfo { hasNextPage endCursor } nodes { name } }
        comments(first: ${COMMENTS}) { pageInfo { hasNextPage endCursor } nodes { ${COMMENT} } }
        timelineItems(first: ${COMMENTS}, itemTypes: [LABELED_EVENT, UNLABELED_EVENT, CLOSED_EVENT, REOPENED_EVENT]) {
          pageInfo { hasNextPage endCursor } nodes { ${EVENT} }
        }`;
const QUERY = `
query($owner: String!, $name: String!, $states: [IssueState!], $since: DateTime, $after: String) {
  repository(owner: $owner, name: $name) {
    issues(first: ${PAGE}, after: $after, states: $states, filterBy: {since: $since},
           orderBy: {field: CREATED_AT, direction: ASC}) {
      pageInfo { hasNextPage endCursor }
      nodes {
        ${NODE}
      }
    }
  }
}`;
const MORE = (field: string, extra: string, node: string) => `
query($id: ID!, $after: String) {
  node(id: $id) {
    ... on Issue {
      ${field}(first: ${COMMENTS}, after: $after${extra}) { pageInfo { hasNextPage endCursor } nodes { ${node} } }
    }
  }
}`;
const MORE_QUERY = {
  labels: MORE("labels", "", "name"),
  comments: MORE("comments", "", COMMENT),
  timelineItems: MORE("timelineItems", ", itemTypes: [LABELED_EVENT, UNLABELED_EVENT, CLOSED_EVENT, REOPENED_EVENT]", EVENT),
};
const REACTIONS = `
query($owner: String!, $name: String!, $states: [IssueState!], $after: String) {
  repository(owner: $owner, name: $name) {
    issues(first: ${PAGE}, after: $after, states: $states, orderBy: {field: CREATED_AT, direction: ASC}) {
      pageInfo { hasNextPage endCursor }
      nodes { number state reactions(first: 50, content: THUMBS_UP) { nodes { content createdAt user { login } } } }
    }
  }
}`;

const ALL_REACTIONS = `
query($owner: String!, $name: String!, $states: [IssueState!], $after: String) {
  repository(owner: $owner, name: $name) {
    issues(first: ${PAGE}, after: $after, states: $states, orderBy: {field: CREATED_AT, direction: ASC}) {
      pageInfo { hasNextPage endCursor }
      nodes { number reactions(first: 100) { totalCount nodes { content user { login } } } }
    }
  }
}`;

/** Every reaction of each issue in STATE, as a connection with its totalCount, by number (stats.closed_reactions). */
export async function fetchAllReactions(gql: GraphQL, repo: string, state: "OPEN" | "CLOSED"): Promise<Map<number, unknown>> {
  const [owner, name] = split(repo);
  const out = new Map<number, unknown>();
  const seen = new Set<string>();
  let after: string | null = null;
  for (;;) {
    const data = (await gql(ALL_REACTIONS, { owner, name, states: [state], after })) as {
      repository: { issues: { pageInfo: PageInfo; nodes: { number: number; reactions?: unknown }[] } } | null;
    };
    const got = data?.repository?.issues;
    if (!got) throw new ForgeError(`unexpected answer from the forge for ${repo}'s reactions`);
    if (!Array.isArray(got.nodes)) throw new ForgeError(`unexpected answer from the forge for ${repo}'s reactions`);
    for (const i of got.nodes) out.set(Number(i.number), i.reactions);
    after = nextCursor(got.pageInfo, seen, `${repo}'s reactions`);
    if (after === null) return out;
  }
}

/** A connection page's cursor to read on from, null at its end (issues.next_cursor). ForgeError where its page status
 * is no boolean, or its cursor is no text, blank or one this connection gave before: no page read twice, no loop. */
export function nextCursor(info: unknown, seen: Set<string>, what: string): string | null {
  const i = info as { hasNextPage?: unknown; endCursor?: unknown } | null;
  if (!i || typeof i !== "object" || typeof i.hasNextPage !== "boolean") throw new ForgeError(`${what}: a page with no page status`);
  if (!i.hasNextPage) return null;
  const cursor = i.endCursor;
  if (typeof cursor !== "string" || !cursor.trim() || seen.has(cursor)) throw new ForgeError(`${what}: a next page with no new cursor`);
  seen.add(cursor);
  return cursor;
}

/** Refuse a listing holding an issue in a state not asked for (issues.asked_only, kit #2114): a forge that filters
 * nothing would serve closed questions as open. The issue's own state is the check; one naming none is the caller's. */
export function askedOnly(nodes: unknown[], states: string[], what: string): void {
  const want = new Set(states.map((s) => String(s).toUpperCase()));
  for (const i of nodes) {
    const n = i && typeof i === "object" ? (i as { state?: unknown; number?: unknown }) : null;
    const state = String(n?.state ?? "").toUpperCase();
    if (state && !want.has(state)) {
      throw new ForgeError(`${what}: asked for ${[...want].sort().join(", ")}, and #${n?.number} came back ${state}: nothing of this read is used`);
    }
  }
}

export type GraphQL = (query: string, variables: Record<string, unknown>) => Promise<unknown>;

/** A GraphQL caller over GitHub's API with the person's token. */
export function githubGraphQL(token: string): GraphQL {
  return async (query, variables) => {
    let res: Response;
    try {
      res = await fetch("https://api.github.com/graphql", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ query, variables }),
      });
    } catch (e) {
      throw new ForgeError(`the forge could not be reached: ${(e as Error).message}`);
    }
    const out = (await res.json().catch(() => null)) as { data?: unknown; errors?: { message: string }[] } | null;
    if (!res.ok || !out || out.errors?.length) {
      // never the answer's text, which may carry what was read (issues.gh and issues.data, L648)
      throw new ForgeError(`the forge said ${res.status}: ${out?.errors?.length ? "it carries errors" : res.statusText || "no diagnostic"}`);
    }
    if (!out.data || typeof out.data !== "object" || Array.isArray(out.data)) {
      throw new ForgeError("unexpected answer from the forge: errors or no data");
    }
    return out.data;
  };
}

function split(repo: string): [string, string] {
  const i = repo.indexOf("/");
  if (i <= 0 || i === repo.length - 1) throw new ForgeError(`an issues repository is owner/name, not '${repo}'`);
  return [repo.slice(0, i), repo.slice(i + 1)];
}

/** Every issue of REPO in STATE, paged to the end, each with the rest of its comments and label events (issues.fetch). */
export async function fetchIssues(gql: GraphQL, repo: string, state: "OPEN" | "CLOSED"): Promise<IssueNode[]> {
  const [owner, name] = split(repo);
  const out: IssueNode[] = [];
  const seen = new Set<string>();
  let after: string | null = null;
  for (;;) {
    const data = (await gql(QUERY, { owner, name, states: [state], after })) as {
      repository: { issues: { pageInfo: PageInfo; nodes: IssueNode[] } } | null;
    };
    const got = data?.repository?.issues;
    if (!got || !Array.isArray(got.nodes)) throw new ForgeError(`unexpected answer from the forge for ${repo}`);
    askedOnly(got.nodes, [state], `${repo}'s issues`);
    for (const issue of got.nodes) {
      issue.state ??= state;
      for (const field of ["labels", "comments", "timelineItems"] as const) await rest(gql, issue, field);
    }
    out.push(...got.nodes);
    after = nextCursor(got.pageInfo, seen, `${repo}'s issues`);
    if (after === null) return cut(out);
  }
}

async function rest(gql: GraphQL, issue: IssueNode, field: "labels" | "comments" | "timelineItems"): Promise<void> {
  const what = `issue #${issue.number}: its ${field}`;
  const conn = (issue[field] ?? {}) as { pageInfo?: PageInfo; nodes: unknown[] };
  if (typeof conn !== "object" || Array.isArray(conn) || (("nodes" in conn || "pageInfo" in conn) && !Array.isArray(conn.nodes))) {
    throw new ForgeError(`${what}: no list of nodes`);
  }
  let info: unknown = conn.pageInfo;
  const seen = new Set<string>();
  let cursor: string | null;
  while (info !== undefined && info !== null && (cursor = nextCursor(info, seen, what)) !== null) {
    if (!issue.id) throw new ForgeError(`${what}: more than one page, and no issue id to read on`);
    const data = (await gql(MORE_QUERY[field], { id: issue.id, after: cursor })) as {
      node: Record<string, { pageInfo: PageInfo; nodes: unknown[] }>;
    };
    const more = data?.node?.[field];
    if (!more || !Array.isArray(more.nodes)) throw new ForgeError(`${what}: unexpected answer: missing nodes`);
    // a continuation with no page status is unknown, never the end (issues.rest, L648)
    if (!more.pageInfo || typeof more.pageInfo !== "object") throw new ForgeError(`${what}: unexpected answer: a continuation with no page status`);
    conn.nodes.push(...more.nodes);
    info = more.pageInfo;
  }
  if (Object.keys(conn).length) conn.pageInfo = { hasNextPage: false, endCursor: null };
}

/** Each issue's thumbs-up in STATE, by number (issues.reactions). */
export async function fetchReactions(gql: GraphQL, repo: string, state: "OPEN" | "CLOSED"): Promise<Map<number, ReactionNode[]>> {
  const [owner, name] = split(repo);
  const out = new Map<number, ReactionNode[]>();
  const seen = new Set<string>();
  let after: string | null = null;
  for (;;) {
    const data = (await gql(REACTIONS, { owner, name, states: [state], after })) as {
      repository: { issues: { pageInfo: PageInfo; nodes: { number: number; state?: string; reactions?: { nodes: ReactionNode[] } }[] } } | null;
    };
    const got = data?.repository?.issues;
    if (!got || !Array.isArray(got.nodes)) throw new ForgeError(`unexpected answer from the forge for ${repo}'s reactions`);
    askedOnly(got.nodes, [state], `${repo}'s reactions`);
    for (const i of got.nodes) out.set(Number(i.number), [...(i.reactions?.nodes ?? [])]);
    after = nextCursor(got.pageInfo, seen, `${repo}'s reactions`);
    if (after === null) return out;
  }
}
