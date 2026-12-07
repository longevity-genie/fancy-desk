/**
 * What the page leaves in the desk's inbox over the forge (the kit's desk protocol, "The desk's inbox", the forge
 * forms; the desk front specification, 5.2): a context request, a note or a message to the asking seat as a comment on
 * the question whose first line is its tag; a star, a project order or a note on the desk as a whole as an issue with
 * its `inbox:<kind>` label. The header is the protocol's `**Key:**` lines, a blank line, then the person's words with
 * their own bold keys softened. A forge entry's From line is left out: its author's login is whose words they are.
 *
 * Every form here is held to the port's own reader (src/lib/kit/inbox.ts) by its tests: what the page writes reads
 * back as a well-formed entry of the kind it means.
 */

import { soften } from "./desk";
import { inboxHolds, type InboxEntry } from "./kit/deskfile";
import { parse } from "./kit/inbox";

export type InboxKind = "context" | "note" | "dm" | "star" | "order";

/** A comment on question ISSUE, or a new issue labelled LABEL. */
export type InboxWrite =
  | { transport: "comment"; kind: InboxKind; issue: number; body: string }
  | { transport: "issue"; kind: InboxKind; label: string; title: string; body: string };

/** The kinds that are the owner's own instruments, never taken from a collaborator (PROTOCOL, "Whose words"). */
export const OWNER_ONLY: ReadonlySet<InboxKind> = new Set(["context", "star", "order"]);

/** The forge's own stamp for Written: the second, in UTC, `2026-12-07T10:15:00Z`. */
export function written(now: Date): string {
  return now.toISOString().replace(/\.\d{3}Z$/, "Z");
}

function header(lines: [string, string][], words: string): string {
  const head = lines.map(([k, v]) => `**${k}:** ${v}`).join("\n");
  const text = soften(words.trim());
  return text ? `${head}\n\n${text}` : head;
}

const REPO_SEAT = /^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*$/;

/** A request for more context on question ISSUE: the owner's only. */
export function contextRequest(issue: number, words: string, now: Date): InboxWrite {
  const body = header([["Kind", "context"], ["Issue", `#${issue}`], ["Written", written(now)]], words);
  return { transport: "comment", kind: "context", issue, body: `<!-- inbox:context -->\n${body}` };
}

/** A note for the secretary about question ISSUE, open or closed. */
export function questionNote(issue: number, words: string, now: Date): InboxWrite {
  if (!words.trim()) throw new Error("a note needs words");
  const body = header([["Kind", "note"], ["Issue", `#${issue}`], ["Written", written(now)]], words);
  return { transport: "comment", kind: "note", issue, body: `<!-- inbox:note -->\n${body}` };
}

/** Words for the seat that asked ISSUE, sent on verbatim: TO is that seat, `<repo>/<seat>`, from its labels. */
export function dmToAsker(issue: number, to: string, words: string, now: Date): InboxWrite {
  if (!REPO_SEAT.test(to)) throw new Error(`the asking seat ${JSON.stringify(to)} is not <repo>/<seat>, so no message can name it`);
  if (!words.trim()) throw new Error("a message needs words");
  const body = header([["Kind", "dm"], ["Issue", `#${issue}`], ["To", to], ["Written", written(now)]], words);
  return { transport: "comment", kind: "dm", issue, body: `<!-- inbox:dm -->\n${body}` };
}

/** A note for the secretary about the desk as a whole. */
export function deskNote(words: string, now: Date): InboxWrite {
  if (!words.trim()) throw new Error("a note needs words");
  return { transport: "issue", kind: "note", label: "inbox:note", title: "A note for the secretary", body: header([["Kind", "note"], ["Written", written(now)]], words) };
}

/** The person's project order, `a < b = c`: the owner's only; the secretary writes order.toml from it. */
export function projectOrder(chain: string, now: Date): InboxWrite {
  if (!chain.trim()) throw new Error("an order needs its chain");
  return { transport: "issue", kind: "order", label: "inbox:order", title: "The project order", body: header([["Kind", "order"], ["Written", written(now)]], chain) };
}

/** The star of an A/B pair: SHOWING as the export printed it, STAR `#N` or `tie`; the owner's only. */
export function star(showing: string, choice: number | "tie", now: Date): InboxWrite {
  if (!showing.trim()) throw new Error("a star needs the pair's showing");
  const value = choice === "tie" ? "tie" : `#${choice}`;
  return {
    transport: "issue",
    kind: "star",
    label: "inbox:star",
    title: `The more important of a pair: ${value}`,
    body: header([["Kind", "star"], ["Showing", showing.trim()], ["Star", value], ["Written", written(now)]], ""),
  };
}

/** The write as the port's reader reads it: its comment's text after the tag, or its issue's body. */
export function asEntry(w: InboxWrite, author: string): InboxEntry {
  const text = w.transport === "comment" ? w.body.slice(w.body.indexOf("\n") + 1) : w.body;
  return parse("https://forge.invalid/o/desk/issues/1", text, "forge", author);
}

/**
 * The questions the write holds the person's word on, so each carries `inbox:pending` before it is posted
 * (PROTOCOL, "The label inbox:pending"): read by the port's own matcher, never by a list of this page's.
 */
export function holds(w: InboxWrite): number[] {
  return [...inboxHolds(asEntry(w, "someone"))].sort((a, b) => a - b);
}

/** The forge calls a write needs, the signed-in person's own (src/lib/github.ts). */
export interface InboxApi {
  addLabel: (issue: number) => Promise<void>;
  removeLabel: (issue: number) => Promise<void>;
  comment: (issue: number, body: string) => Promise<void>;
  open: (title: string, body: string, label: string) => Promise<number>;
  close: (issue: number, why: string) => Promise<void>;
}

/** What a write did: where it went, and the questions whose `inbox:pending` could not be put on (said on the card). */
export interface Sent {
  issue: number;
  labelFailed: number[];
  replaced: number[];
}

/**
 * Posts W in the protocol's order: `inbox:pending` on every question it holds first, so no moment shows the entry
 * and the label off; a label that fails is said and the entry still goes; an entry that fails takes the labels it put
 * on off again, and throws. REPLACES are the person's earlier entries still waiting that this one supersedes (an
 * order: the latest is the order); each is closed after this one is open, never before.
 */
export async function sendInbox(api: InboxApi, w: InboxWrite, replaces: number[] = []): Promise<Sent> {
  const labelled: number[] = [];
  const labelFailed: number[] = [];
  for (const n of holds(w)) {
    try {
      await api.addLabel(n);
      labelled.push(n);
    } catch {
      labelFailed.push(n);
    }
  }
  let issue: number;
  try {
    if (w.transport === "comment") {
      await api.comment(w.issue, w.body);
      issue = w.issue;
    } else issue = await api.open(w.title, w.body, w.label);
  } catch (e) {
    for (const n of labelled) await api.removeLabel(n).catch(() => undefined);
    throw e;
  }
  const replaced: number[] = [];
  for (const old of replaces) {
    if (old === issue) continue;
    await api.close(old, `Replaced by #${issue}, a later ${w.kind} from the same person.`);
    replaced.push(old);
  }
  return { issue, labelFailed, replaced };
}
