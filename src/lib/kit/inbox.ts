/**
 * The desk's inbox: its file format and its two transports (classes/desk/desk_inbox.py). A file of the clone's
 * inbox/ is read where a source can list them; a forge submission (an issue labelled with an inbox kind, or a comment
 * whose first line is an inbox tag) is read from the issues, and stays pending until the desk's secretary posts its
 * receipt. The locator is a path or a forge permalink.
 *
 * Ported from agent-seat-blueprints (MIT License, Copyright (c) 2026 winternewt); see docs/KIT_PORT.md.
 */

import { FIELD_RE, RECEIPT_UNKNOWN, type Desk, type InboxEntry } from "./deskfile";
import { epicKind, ForgeError, inboxComment, inboxLabels, relayTarget, routedIssue, type IssueNode } from "./forge";
import { PyValueError, repr, rstrip, sortedBy, splitlines, strip } from "./py";
import { asVerdict, parseShowing } from "./trial";

export const KINDS = ["answer", "context", "star", "order", "note", "dm"];
const COMMENT_TAG = /^<!-- inbox:([a-z]+) -->$/;

/** The login a file's From line names (`web, as <login>` or `hand, as <login>`), else "" (desk_inbox.file_login). */
export function fileLogin(line: string): string {
  const m = /^(?:web|hand), as ([^\s,]+)$/.exec(line);
  return m ? m[1]! : "";
}

/** One entry's header and words read into its record (desk_inbox.parse). */
export function parse(locator: string, text: string, source: "file" | "forge" = "file", author: string | null = null): InboxEntry {
  const fields: Record<string, string> = {};
  const repeated: string[] = [];
  const normal = text.replaceAll("\r\n", "\n");
  const cut = /\n[ \t]*\n/.exec(normal);
  const header = cut ? normal.slice(0, cut.index) : normal;
  let words = cut ? normal.slice(cut.index + cut[0].length) : "";
  for (const line of splitlines(header)) {
    for (const f of line.matchAll(FIELD_RE())) {
      const key = f[1]!.toLowerCase().trim();
      if (key in fields && !(key === "from" && source === "forge")) repeated.push(key);
      fields[key] = f[2]!.trim();
    }
  }
  const field = (k: string) => strip(rstrip(fields[k] ?? "", "."));
  // Stuck is the secretary's annotation in a file; a forge author cannot set it
  const stuck = source === "file" ? [...text.matchAll(/^\*\*Stuck:\*\*[ \t]*(.*)$/gm)].map((m) => m[1]!) : [];
  if (stuck.length) words = words.replace(/^\*\*Stuck:\*\*.*$/gm, "");
  words = words.trim();
  const kind = field("kind").toLowerCase();
  const showing = fields["showing"] ?? "";
  const star = field("star");
  const to = field("to");
  const number = /^#?([1-9]\d*)$/.exec(field("issue"));
  const issue = number ? Number(number[1]) : null;
  let problem = "";
  if (repeated.length) problem = `repeated inbox header: ${repeated.join(", ")}`;
  else if (!KINDS.includes(kind)) problem = `**Kind:** is ${repr(kind || "missing")}, not one of ${KINDS.join(", ")}`;
  else if (!issue && ("issue" in fields || kind === "answer" || kind === "context")) problem = "**Issue:** missing or not #N";
  else if (kind === "star" && !(showing && star)) problem = "a star needs **Showing:** and **Star:**";
  else if ((kind === "note" || kind === "order") && !words) problem = `a ${kind} needs the person's words after the header`;
  else if (kind === "dm" && !(issue && /^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*$/.test(to) && words)) {
    problem = "a dm needs **Issue:** #N, **To:** <repo>/<seat> and the person's words after the header";
  }
  return {
    file: locator,
    source,
    url: source === "forge" ? locator : null,
    kind,
    issue,
    from: source === "forge" ? author : field("from") || null,
    to: to || null,
    showing,
    star,
    written: field("written"),
    stuck: stuck.length ? stuck[stuck.length - 1]!.trim() : "",
    problem,
    words,
  } as InboxEntry & { words: string };
}

function record(e: InboxEntry & { words?: string }): InboxEntry {
  const { words: _words, ...rest } = e;
  void _words;
  return rest;
}

/** The files of inbox/, each as it reads; one that cannot be read says so (desk_inbox.file_entries). */
export function fileEntries(files: { name: string; text: string | null }[]): InboxEntry[] {
  const out: InboxEntry[] = [];
  for (const p of sortedBy(files, (f) => [f.name])) {
    if (p.name.startsWith(".")) continue;
    const locator = `inbox/${p.name}`;
    if (p.text === null) {
      const item = parse(locator, "");
      item.problem = "cannot be read: 'utf-8' codec can't decode the file";
      out.push(item);
    } else out.push(parse(locator, p.text));
  }
  return out;
}

/** The issue number, or the comment's `issuecomment-N`, a permalink names (desk_inbox.target_of). */
export function targetOf(url: string): string {
  const m = /\/issues\/([1-9]\d*)(?:#(issuecomment-[1-9]\d*))?$/.exec(url);
  if (!m || url.endsWith("\n")) throw new ForgeError(`inbox entry without a usable issue or comment permalink: ${repr(url)}`);
  return m[2] ?? m[1]!;
}

interface Authored {
  url?: string | undefined;
  author?: { login: string } | null | undefined;
}

function forgeEntry(desk: Desk, obj: Authored, tag: string, text: string, question: number | null = null): InboxEntry {
  const url = obj.url;
  if (!url) throw new ForgeError("inbox entry without a forge permalink; refresh the desk's kept copy");
  const author = obj.author?.login || null;
  const r = parse(url, text, "forge", author);
  const owner = desk.owner.toLowerCase();
  if (!author) r.problem = "whose words: unknown forge author";
  else if (["context", "star", "order"].includes(tag) && author.toLowerCase() !== owner) r.problem = `${tag} is the owner's own; from ${author}`;
  else if (tag !== r.kind || !KINDS.includes(tag)) r.problem = `inbox tag or label ${repr(tag)} disagrees with **Kind:** ${repr(r.kind)}`;
  else if (question !== null && (!["context", "note", "dm"].includes(tag) || question !== r.issue)) {
    r.problem = `${tag} needs its proper transport and **Issue:** #${question} on this thread`;
  } else if (question === null && (!["star", "order", "note"].includes(tag) || r.issue !== null)) {
    r.problem = `${tag} on a labelled issue must be about the desk or a pair`;
  } else if (tag === "star" && !r.problem) {
    try {
      const showing = parseShowing(r.showing);
      if (!asVerdict(showing, r.star)) throw new PyValueError("the Star line does not name a verdict for this showing");
    } catch (e) {
      if (!(e instanceof PyValueError)) throw e;
      r.problem = e.message;
    }
  }
  return r;
}

/** The forge submissions still pending among NODES, the desk's issues read (desk_inbox.forge_entries). */
export function forgeEntries(desk: Desk, secretary: string | null, nodes: IssueNode[]): InboxEntry[] {
  const latest = new Map<number, IssueNode>();
  for (const node of nodes) latest.set(node.number, node);
  const out: InboxEntry[] = [];
  for (const node of latest.values()) {
    const kinds = routedIssue(node) ? [] : inboxLabels(node);
    const relayed = new Map<string, boolean | null>();
    for (const c of node.comments.nodes) {
      const receipt = relayTarget(c, secretary);
      if (receipt) relayed.set(receipt[0], receipt[1]);
    }
    const candidates: InboxEntry[] = [];
    if (kinds.length && node.state === "OPEN") candidates.push(forgeEntry(desk, node, kinds.join(","), node.body || ""));
    for (const c of node.comments.nodes) {
      const body = (c.body || "").replaceAll("\r\n", "\n");
      if (!inboxComment(body) || relayTarget(c, secretary)) continue;
      const nl = body.indexOf("\n");
      const first = nl === -1 ? body : body.slice(0, nl);
      const rest = nl === -1 ? "" : body.slice(nl + 1);
      const m = COMMENT_TAG.exec(first);
      const item = forgeEntry(desk, c, m ? m[1]! : "", rest, node.number);
      if (!m) item.problem = "malformed inbox tag on the first line";
      else if (kinds.length || epicKind(node)) item.problem = "an inbox comment belongs on a desk question";
      else if (!item.problem && m[1] === "context" && node.state === "CLOSED") {
        item.problem = "the question closed before the context request was relayed";
      }
      candidates.push(item);
    }
    for (const item of candidates) {
      const target = targetOf(item.url!);
      const status = relayed.has(target) ? relayed.get(target)! : false;
      if (status === null) item.problem = [item.problem, RECEIPT_UNKNOWN].filter(Boolean).join("; ");
      if (status !== true) out.push(item);
    }
  }
  return out;
}

/**
 * The inbox as the export reads it (desk_inbox.read_inbox on a desk on issues): the clone's files where FILES lists
 * them (null where no clone is read), then the forge's pending submissions among NODES.
 */
export function readInbox(
  desk: Desk,
  secretary: string | null,
  files: { name: string; text: string | null }[] | null,
  nodes: IssueNode[],
): InboxEntry[] {
  const local = files === null ? [] : fileEntries(files);
  const remote = new Map<string, InboxEntry>();
  for (const e of forgeEntries(desk, secretary, nodes)) remote.set(e.url!, e);
  const owner = desk.owner.toLowerCase();
  for (const r of local) {
    if (!r.problem && ["context", "star", "order"].includes(r.kind) && fileLogin(r.from ?? "").toLowerCase() !== owner) {
      r.problem = `${r.kind} is the owner's own; from ${r.from || "unknown"}`;
    }
  }
  return [...local, ...remote.values()].map(record);
}
