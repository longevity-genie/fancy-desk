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
import { rstrip, splitlines, squash, strip } from "./py";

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
  labels: { nodes: { name: string }[] };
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

export class ForgeError extends Error {}

const READS = [
  "reconciled",
  "conflict",
  "answer",
  "revised",
  "withdrawn",
  "withdrawal retracted",
  "reply",
  "your move",
  "done",
  "answered by",
  "asked back",
  "taken",
  "update",
  "closed",
];
const OWNER_ANSWER = /^\s*(?:A|Answer)\s*:\s*([\s\S]+)$/i;
const TOOK = /<!-- took:(recommended|other) -->/;
export const FROM = /<!-- from:([a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*) -->\s*(?:<!-- post:[0-9a-f]+ -->\s*)?$/i;
const RELAYED_NOTE = /<!-- relayed:note -->\s*(?:<!-- from:[^>]*-->\s*)?(?:<!-- post:[0-9a-f]+ -->\s*)?$/i;
const BOT = ["github-actions", "github-actions[bot]"];
export const EPIC_KINDS = ["retro", "dream"];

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
export function withParents(open: IssueNode[], closed: IssueNode[]): { open: IssueNode[]; closed: IssueNode[] } {
  const every = new Map<number, IssueNode>();
  for (const n of [...open, ...closed]) every.set(n.number, n);
  const fill = (n: IssueNode): IssueNode => {
    const p = n.parent;
    if (p && !("labels" in p) && every.has(Number(p.number))) {
      const up = every.get(Number(p.number))!;
      return { ...n, parent: { ...p, state: up.state || p.state, labels: up.labels } };
    }
    return n;
  };
  return { open: open.map(fill), closed: closed.map(fill) };
}

function short(text: string, width = 60): string {
  if (text.length <= width) return text;
  const head = text.slice(0, width);
  const sp = head.lastIndexOf(" ");
  return (sp === -1 ? head : head.slice(0, sp)) + "…";
}

/** One issue as a Question (forge.to_question). */
export function toQuestion(issue: IssueNode, owner: string): Question {
  const n = issue.number;
  const q = new Question(`#${n}`, { title: issue.title.trim(), handle: `#${n}`, raw: issue as never, owner });
  const labels = issue.labels.nodes.map((l) => l.name);
  for (const lab of labels) {
    const i = lab.indexOf(":");
    const key = i === -1 ? lab : lab.slice(0, i);
    const val = i === -1 ? "" : lab.slice(i + 1);
    if ((key === "repo" || key === "seat") && val) q[key] = val;
    else if (key === "tag" && val) q.fields["tag"] = val;
    else if (/^S[1-4]$/.test(lab)) q.fields["severity"] = lab;
  }
  for (const line of splitlines(issue.body ?? "")) {
    for (const f of line.matchAll(FIELD_RE())) {
      const key = f[1]!.trim().toLowerCase();
      const val = strip(rstrip(f[2]!.trim(), "."));
      if (!EVENT_KEYS.includes(key) && key !== "severity" && key !== "tag") q.fields[key] = val;
    }
  }
  if (!("asked" in q.fields)) q.fields["asked"] = issue.createdAt;
  readCount(q, issue.body ?? "");

  const lower = owner.toLowerCase();
  const asker = q.repo && q.seat ? `${q.repo}/${q.seat}` : "";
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
    const note = !lines.length && author.toLowerCase() !== lower && RELAYED_NOTE.test(body);
    if (relayed || note || (author.toLowerCase() === lower && !lines.length)) {
      const text = body.replace(/^\s*\*\*Asked back:\*\*/, "").replace(/<!--[\s\S]*?-->/g, "");
      remarks.push([t, squash(text)]);
      askedBack = remarks[remarks.length - 1]![1];
      if (note) noted.add(t);
      else timed.push([t, "asked back", askedBack]);
    } else {
      const sender = FROM.exec(body);
      const othersNote = !lines.length && asker && sender !== null && sender[1]!.toLowerCase() !== asker.toLowerCase();
      if (author.toLowerCase() !== lower && !othersNote) {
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
    if (lines.some(([k]) => k === "answer" || k === "revised") && !lines.some(([k]) => k === "reconciled")) {
      q.voices.push([t, by, body]);
    }
    if (lines.some(([k]) => k === "conflict")) q.conflictPost = [t, body];
    const keys: string[] = [];
    for (const line of lines) {
      let [k] = line;
      const v = line[1];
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
      if (["answer", "revised", "withdrawn", "withdrawal retracted", "answered by"].includes(k)) {
        q.changed = Math.max(q.changed ?? t, edited > t ? edited : t);
      }
    }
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
  settleMajorities(q);
  if (q.answered()) q.remarks = q.remarks.filter(([t]) => !noted.has(t));
  q.closed = Boolean(issue.closedAt);
  finish(q);
  return q;
}

// --- reading the forge from the browser: the kit's own queries -----------------------------------------------------

const PAGE = 50;
const COMMENTS = 100;
const COMMENT = "id author { login } body createdAt updatedAt";
const EVENT = `__typename
            ... on LabeledEvent { createdAt label { name } }
            ... on UnlabeledEvent { createdAt label { name } }`;
const NODE = `id number title body url state createdAt updatedAt closedAt stateReason author { login }
        parent { number state } subIssuesSummary { total }
        labels(first: 40) { nodes { name } }
        comments(first: ${COMMENTS}) { pageInfo { hasNextPage endCursor } nodes { ${COMMENT} } }
        timelineItems(first: ${COMMENTS}, itemTypes: [LABELED_EVENT, UNLABELED_EVENT]) {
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
  comments: MORE("comments", "", COMMENT),
  timelineItems: MORE("timelineItems", ", itemTypes: [LABELED_EVENT, UNLABELED_EVENT]", EVENT),
};
const REACTIONS = `
query($owner: String!, $name: String!, $states: [IssueState!], $after: String) {
  repository(owner: $owner, name: $name) {
    issues(first: ${PAGE}, after: $after, states: $states, orderBy: {field: CREATED_AT, direction: ASC}) {
      pageInfo { hasNextPage endCursor }
      nodes { number reactions(first: 50, content: THUMBS_UP) { nodes { content createdAt user { login } } } }
    }
  }
}`;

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
      throw new ForgeError(`the forge said ${res.status}: ${out?.errors?.map((e) => e.message).join("; ") ?? res.statusText}`);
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
  let after: string | null = null;
  for (;;) {
    const data = (await gql(QUERY, { owner, name, states: [state], after })) as {
      repository: { issues: { pageInfo: PageInfo; nodes: IssueNode[] } } | null;
    };
    const got = data?.repository?.issues;
    if (!got) throw new ForgeError(`unexpected answer from the forge for ${repo}`);
    for (const issue of got.nodes) {
      issue.state ??= state;
      for (const field of ["comments", "timelineItems"] as const) await rest(gql, issue, field);
    }
    out.push(...got.nodes);
    if (!got.pageInfo.hasNextPage) return cut(out);
    after = got.pageInfo.endCursor;
  }
}

async function rest(gql: GraphQL, issue: IssueNode, field: "comments" | "timelineItems"): Promise<void> {
  const conn = issue[field] as { pageInfo?: PageInfo; nodes: unknown[] };
  let info = conn.pageInfo;
  while (info?.hasNextPage) {
    if (!issue.id || !info.endCursor) {
      throw new ForgeError(`issue #${issue.number}: more ${field} than one page, and no cursor to read on`);
    }
    const data = (await gql(MORE_QUERY[field], { id: issue.id, after: info.endCursor })) as {
      node: Record<string, { pageInfo: PageInfo; nodes: unknown[] }>;
    };
    const more = data?.node?.[field];
    if (!more) throw new ForgeError(`issue #${issue.number}: unexpected answer reading its ${field}`);
    conn.nodes.push(...more.nodes);
    info = more.pageInfo;
  }
  conn.pageInfo = { hasNextPage: false, endCursor: null };
}

/** Each issue's thumbs-up in STATE, by number (issues.reactions). */
export async function fetchReactions(gql: GraphQL, repo: string, state: "OPEN" | "CLOSED"): Promise<Map<number, ReactionNode[]>> {
  const [owner, name] = split(repo);
  const out = new Map<number, ReactionNode[]>();
  let after: string | null = null;
  for (;;) {
    const data = (await gql(REACTIONS, { owner, name, states: [state], after })) as {
      repository: { issues: { pageInfo: PageInfo; nodes: { number: number; reactions?: { nodes: ReactionNode[] } }[] } } | null;
    };
    const got = data?.repository?.issues;
    if (!got) throw new ForgeError(`unexpected answer from the forge for ${repo}'s reactions`);
    for (const i of got.nodes) out.set(Number(i.number), [...(i.reactions?.nodes ?? [])]);
    if (!got.pageInfo.hasNextPage) return out;
    after = got.pageInfo.endCursor;
  }
}
