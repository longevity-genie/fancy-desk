/**
 * The desk read from its raw issues: one question per open issue, its project and seat from the `repo:` and
 * `seat:` labels the kit's desk protocol puts on every question. Nothing here recomputes the kit's priority
 * formula: until the TypeScript port of `export.py` lands (docs/ROADMAP.md RM2), questions are listed by
 * their severity label and then by age, and every view says that this is not the kit's order.
 */

import type { DeskSource } from "./kit/export";
import { EPIC_KINDS, type IssueNode, type ReactionNode } from "./kit/forge";

/** An issue as GitHub's REST API returns it, reduced to what the front reads. */
export interface RawIssue {
  number: number;
  title: string;
  html_url: string;
  body: string | null;
  created_at: string;
  updated_at: string;
  comments: number;
  labels: ReadonlyArray<{ name?: string } | string>;
  pull_request?: unknown;
}

export interface Question {
  number: number;
  title: string;
  url: string;
  body: string;
  repo: string | null;
  seat: string | null;
  /** 1 (irreversible or public) to 4, from the `S<n>` label; null when the issue carries none. */
  severity: number | null;
  tag: string | null;
  labels: string[];
  created: string;
  updated: string;
  comments: number;
  /** An epic (a retro or a dream) is no question: kept apart, as the kit's export keeps it. */
  epic: boolean;
}

export interface Project {
  id: string;
  remote: string | null;
  note: string | null;
  questions: Question[];
  seats: string[];
  epics: number;
}

/** What the desk's `repos.toml` says of one repository. */
export interface RepoEntry {
  id: string;
  remote: string | null;
  note: string | null;
  desk: boolean;
}

/** The kinds the kit reads as an epic (forge.EPIC_KINDS: retro, dream, interview, build), and the older plain mark. */
const EPIC_LABELS = new Set([...EPIC_KINDS, "epic"]);

function labelNames(labels: RawIssue["labels"]): string[] {
  return labels
    .map((l) => (typeof l === "string" ? l : (l.name ?? "")))
    .filter((n) => n !== "")
    .sort();
}

function prefixed(labels: string[], prefix: string): string | null {
  const hit = labels.find((l) => l.startsWith(prefix));
  return hit === undefined ? null : hit.slice(prefix.length);
}

/** A question from what both of GitHub's answers carry: the labels, and the rest as the card shows it. */
function question(
  labels: string[],
  q: Pick<Question, "number" | "title" | "url" | "body" | "created" | "updated" | "comments">,
): Question {
  const sev = labels.map((l) => /^S([1-4])$/.exec(l)).find((m) => m !== null);
  return {
    ...q,
    repo: prefixed(labels, "repo:"),
    seat: prefixed(labels, "seat:"),
    severity: sev ? Number(sev[1]) : null,
    tag: prefixed(labels, "tag:"),
    labels,
    epic: labels.some((l) => EPIC_LABELS.has(l)),
  };
}

/**
 * A question from an issue node as the kit's GraphQL query reads it (src/lib/kit/forge.ts, fetchIssues), the one read
 * of the open issues the kit's reading and the cards share. The query reads issues only, never a pull request; its
 * comments and labels come whole (fetchIssues reads every page). DESK names the issue's page where the node lacks one.
 */
export function toQuestion(node: IssueNode, desk: string): Question {
  return question(labelNames(node.labels.nodes), {
    number: node.number,
    title: node.title,
    url: node.url ?? `https://github.com/${desk}/issues/${node.number}`,
    body: node.body ?? "",
    created: node.createdAt,
    updated: node.updatedAt ?? node.createdAt,
    comments: node.comments.nodes.length,
  });
}

/** A question from an issue of GitHub's REST answer (the Closed page's read), or null for a pull request. */
export function restQuestion(issue: RawIssue): Question | null {
  if (issue.pull_request !== undefined) return null;
  return question(labelNames(issue.labels), {
    number: issue.number,
    title: issue.title,
    url: issue.html_url,
    body: issue.body ?? "",
    created: issue.created_at,
    updated: issue.updated_at,
    comments: issue.comments,
  });
}

/**
 * The person's words are data, never a protocol line: every bold key (`**Withdrawn:**`, `**Answer (items 2):**`,
 * `**Stuck:**`) is softened to `**Withdrawn**:`, which reads the same on GitHub and which the kit's line reader never
 * takes for a field.
 */
export function soften(text: string): string {
  return text.replace(/\*\*([A-Za-z][A-Za-z ]*(?: \([^)]*\))?):\*\*/g, "**$1**:");
}

/**
 * An answer as the kit reads it from the signed-in person (its desk protocol, contract 2): the desk's owner answers
 * with `A:`; anyone else with `**Answer:**` then `**Answered by:** <login>`, since the kit takes only the owner's `A:`
 * as an answer and a collaborator's as a plain comment. The owner unknown is refused, never guessed.
 */
export function asAnswer(text: string, login: string, owner: string | null): string {
  if (owner === null || owner === "") {
    throw new Error("the desk's owner is unknown (the kit's reading failed), so the answer's form is too; nothing was posted");
  }
  const words = soften(text);
  if (login.toLowerCase() === owner.toLowerCase()) return /^a:\s/i.test(words) ? words : `A: ${words}`;
  return `**Answer:** ${words.replace(/^a:\s*/i, "")}\n**Answered by:** ${login}`;
}

/** Severity first (S1 before S4, none last), then the oldest first; the number breaks ties, so the order is stable. */
export function byInterimOrder(a: Question, b: Question): number {
  const sa = a.severity ?? 9;
  const sb = b.severity ?? 9;
  if (sa !== sb) return sa - sb;
  if (a.created !== b.created) return a.created < b.created ? -1 : 1;
  return a.number - b.number;
}

/** The key a question without a `repo:` label is filed under: the kit calls these misfiled. */
export const MISFILED = "(no repo label)";

/**
 * Every project the desk knows: each repository `repos.toml` registers (a desk it follows excluded), and each
 * `repo:` label an open question carries that the file does not register, so no question is ever dropped.
 * Projects come in `order` (the person's order, ids not in it after, alphabetically).
 */
export function groupProjects(questions: Question[], repos: RepoEntry[], order: string[] = []): Project[] {
  const byId = new Map<string, Project>();
  for (const r of repos) {
    if (r.desk) continue;
    byId.set(r.id, { id: r.id, remote: r.remote, note: r.note, questions: [], seats: [], epics: 0 });
  }
  for (const q of questions) {
    const id = q.repo ?? MISFILED;
    let p = byId.get(id);
    if (p === undefined) {
      p = { id, remote: null, note: null, questions: [], seats: [], epics: 0 };
      byId.set(id, p);
    }
    if (q.epic) {
      p.epics += 1;
      continue;
    }
    p.questions.push(q);
    if (q.seat !== null && !p.seats.includes(q.seat)) p.seats.push(q.seat);
  }
  const rank = new Map(order.map((id, i) => [id, i]));
  const projects = [...byId.values()];
  for (const p of projects) {
    p.questions.sort(byInterimOrder);
    p.seats.sort();
  }
  return projects.sort((a, b) => {
    const ra = rank.get(a.id) ?? Number.MAX_SAFE_INTEGER;
    const rb = rank.get(b.id) ?? Number.MAX_SAFE_INTEGER;
    if (ra !== rb) return ra - rb;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

/**
 * The desk's `repos.toml`, read for its `[repo.<id>]` tables only: `remote`, `note` and `desk` (the kit writes
 * this file in a TOML subset of sections and string, integer or boolean values). A line it cannot read is skipped.
 */
export function parseReposToml(text: string): RepoEntry[] {
  const out: RepoEntry[] = [];
  let cur: RepoEntry | null = null;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) continue;
    const head = /^\[repo\.([a-z0-9-]+)\]$/.exec(line);
    if (head) {
      cur = { id: head[1] ?? "", remote: null, note: null, desk: false };
      out.push(cur);
      continue;
    }
    if (line.startsWith("[")) {
      cur = null;
      continue;
    }
    if (cur === null) continue;
    const kv = /^([a-z_]+)\s*=\s*(.+)$/.exec(line);
    if (!kv) continue;
    const key = kv[1];
    const value = (kv[2] ?? "").replace(/\s+#.*$/, "");
    const str = /^"((?:[^"\\]|\\.)*)"$/.exec(value);
    if (key === "remote" && str) cur.remote = str[1] ?? null;
    else if (key === "note" && str) cur.note = (str[1] ?? "").replace(/\\"/g, '"');
    else if (key === "desk") cur.desk = value === "true";
  }
  return out;
}

/**
 * The person's project order from the desk's `order.toml` (the kit's desk protocol, "Questions come in sets by
 * project"): `chain = "a < b < c = d < e"`, e mattering most; `>` says the same the other way; `=` ties. Returns the
 * ids most important first, a tie kept in the order written. A chain that mixes `<` and `>`, repeats an id, or names
 * an id not in `known` is refused whole, as the protocol says: [] then, and no file or an empty chain is [] too, so
 * the projects sort by name and the view says no order is set.
 */
export function parseOrderToml(text: string, known: ReadonlySet<string>): string[] {
  const m = /^\s*chain\s*=\s*"([^"]*)"/m.exec(text);
  const chain = (m?.[1] ?? "").trim();
  if (chain === "") return [];
  const lt = chain.includes("<");
  const gt = chain.includes(">");
  if (lt && gt) return [];
  const steps = chain.split(/\s*[<>]\s*/).map((step) => step.split(/\s*=\s*/));
  const ids = steps.flat();
  if (new Set(ids).size !== ids.length || ids.some((id) => !known.has(id))) return [];
  return (lt ? steps.reverse() : steps).flat();
}

/** One seat's open load: how many questions wait, the worst severity among them, the oldest ask. */
export interface SeatLoad {
  seat: string;
  count: number;
  /** 1 is worst; null when none of the seat's questions carries a severity. */
  worst: number | null;
  /** ISO time of the seat's oldest open question. */
  oldest: string;
}

/** Every seat with an open question, the longest-waiting first; a question without a seat is hygiene's, not here. */
export function seatSummary(questions: Question[]): SeatLoad[] {
  const by = new Map<string, Question[]>();
  for (const q of questions) {
    if (q.seat === null) continue;
    const list = by.get(q.seat);
    if (list === undefined) by.set(q.seat, [q]);
    else list.push(q);
  }
  return [...by.entries()]
    .map(([seat, qs]) => ({
      seat,
      count: qs.length,
      worst: qs.reduce<number | null>((w, q) => (q.severity === null ? w : w === null ? q.severity : Math.min(w, q.severity)), null),
      oldest: qs.reduce((o, q) => (q.created < o ? q.created : o), qs[0]!.created),
    }))
    .sort((a, b) => (a.oldest !== b.oldest ? (a.oldest < b.oldest ? -1 : 1) : a.seat < b.seat ? -1 : 1));
}

/** One kind of malformed question the kit would struggle with, and the questions carrying it. */
export interface HygieneKind {
  kind: string;
  questions: Question[];
}

/**
 * The desk's hygiene: each problem kind once, with its questions. `registered` is the set of repo ids
 * `repos.toml` registers; null when the desk has no readable repos.toml, and then whether a `repo:` label
 * is registered is unknown and that kind is not reported (unknown is not a yes or a no).
 */
export function hygiene(questions: Question[], registered: ReadonlySet<string> | null): HygieneKind[] {
  const kinds: Array<[string, (q: Question) => boolean]> = [
    ["no severity label (S1–S4)", (q) => q.severity === null],
    ["no seat: label", (q) => q.seat === null],
    ["no repo: label", (q) => q.repo === null],
    ["more than one seat: label", (q) => q.labels.filter((l) => l.startsWith("seat:")).length > 1],
    ["more than one tag: label", (q) => q.labels.filter((l) => l.startsWith("tag:")).length > 1],
  ];
  if (registered !== null) {
    kinds.push(["a repo: label repos.toml does not register", (q) => q.repo !== null && !registered.has(q.repo)]);
  }
  return kinds.map(([kind, test]) => ({ kind, questions: questions.filter(test) })).filter((k) => k.questions.length > 0);
}

/**
 * The desk's source with each state of its issues read once per load: the kit's reading (export.ts), the stats port
 * (stats.ts) and the cards share one GraphQL read (fetchIssues) of the open issues and one of the closed, whichever
 * asks first; the reactions (fetchReactions) likewise, one read per state. Any other repository, and every other read,
 * passes through. A failed read stays the answer for everyone who asks in that load, never read again behind their
 * backs. `open()` is the cards' side of it; `prefetch()` starts the closed issues' and closed reactions' reads at once,
 * so the kit's reading, which asks for the reactions only after the issues (export.ts, as the kit does), finds them
 * already under way: the same reads, side by side instead of one after the other.
 */
export function sharedReads(
  base: DeskSource,
  desk: string,
): { source: DeskSource; open: () => Promise<IssueNode[]>; prefetch: () => void } {
  const reads = new Map<"OPEN" | "CLOSED", Promise<IssueNode[]>>();
  const reacts = new Map<"OPEN" | "CLOSED", Promise<Map<number, ReactionNode[]>>>();
  const once = (state: "OPEN" | "CLOSED") => {
    let r = reads.get(state);
    if (r === undefined) reads.set(state, (r = base.issues(desk, state)));
    return r;
  };
  const reactOnce = (state: "OPEN" | "CLOSED") => {
    let r = reacts.get(state);
    if (r === undefined) reacts.set(state, (r = base.reactions(desk, state)));
    return r;
  };
  return {
    source: {
      ...base,
      issues: (repo, state) => (repo === desk ? once(state) : base.issues(repo, state)),
      reactions: (repo, state) => (repo === desk ? reactOnce(state) : base.reactions(repo, state)),
    },
    open: () => once("OPEN"),
    // a prefetched read that fails is still the answer whoever asks for it; the catch only keeps the browser from
    // calling it unhandled while no one has asked yet
    prefetch: () => {
      once("CLOSED").catch(() => {});
      reactOnce("CLOSED").catch(() => {});
    },
  };
}
