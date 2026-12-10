/**
 * Taking an answer back, pausing a decision, and the stamp (the desk front specification, 5.5 and 7.6), read by the
 * port's own rules (src/lib/kit/): what may be undone is what the kit reads as the signed-in person's answer, settling.
 *
 * The kit's desk protocol (at the pinned tag) names no undo, no pause and no urgent note: Undo deletes the person's own
 * answer comment, which the kit then never read; Pause is a late answer in the person's own form; and each leaves the
 * secretary a plain note on the question (the protocol's `note` kind, src/lib/inbox-write.ts) opening "Urgent:", so
 * it tells the asker. The words "urgent" carry no protocol meaning; the secretary reads them as the person's.
 */

import { asAnswer } from "./desk";
import { questionNote, type InboxWrite } from "./inbox-write";
import { bucket } from "./kit/deskfile";
import { type IssueNode, toQuestion } from "./kit/forge";

/** The comment Undo deletes, or why nothing may be undone: the question as it stands now, never as it was shown. */
export type UndoTarget = { ok: true; comment: number } | { ok: false; why: string };

/**
 * The signed-in LOGIN's own answer that the kit reads as standing and still settling on ISSUE (the owner's in its
 * settle window, anyone else's in the owner's objection window): the last comment under LOGIN that reads as an answer
 * or a revision. A question closed meanwhile (changed by a late answer instead), withdrawn, ended by a Done, answered
 * by someone else, or answered under another login (a relay) is refused, each saying why.
 */
export function undoTarget(issue: IssueNode | undefined, login: string, owner: string, secretary: string | null): UndoTarget {
  if (issue === undefined) return { ok: false, why: "the question is no longer open: a closed decision is changed by a late answer" };
  const q = toQuestion(issue, owner, secretary);
  if (q.withdrawn()) return { ok: false, why: "its asker withdrew the question" };
  const b = bucket(q, owner);
  if ((b !== "settling" && b !== "notice") || !q.answered()) return { ok: false, why: "no answer is settling on it now" };
  const who = q.answerer(owner) || owner;
  if (who.toLowerCase() !== login.toLowerCase()) return { ok: false, why: `the answer that stands is ${who}'s, not yours` };
  const nodes = issue.comments.nodes;
  for (let i = q.comments.length - 1; i >= 0; i--) {
    const [, , author, , readsAs] = q.comments[i]!;
    if ((readsAs === "answer" || readsAs === "revised") && author.toLowerCase() === login.toLowerCase()) {
      const id = /#issuecomment-(\d+)$/.exec(nodes[i]?.url ?? "");
      if (!id) return { ok: false, why: "unknown which comment it is (GitHub gave no comment link)" };
      return { ok: true, comment: Number(id[1]) };
    }
  }
  return { ok: false, why: "the answer that stands was not posted under your login (a relay), so it is not yours to delete" };
}

/** The note that tells the secretary an answer was taken back: the asker stops any work begun on it. */
export function undoNote(issue: number, now: Date): InboxWrite {
  return questionNote(
    issue,
    "Urgent: I took back my answer on this question before it settled (its comment is deleted). Tell the asker to stop any work begun on it.",
    now,
  );
}

/** Pause's words, as the late answer that holds a closed decision (5.5). */
export const PAUSE_WORDS = "pause this: hold any work on this decision until I answer again";

/** Pause on a closed question: the late answer in LOGIN's own form (the owner's `A:`), then the note for the secretary. */
export function pause(issue: number, login: string, owner: string | null, now: Date): { answer: string; note: InboxWrite } {
  return {
    answer: asAnswer(PAUSE_WORDS, login, owner),
    note: questionNote(issue, "Urgent: I paused this decision with a late answer. Tell the asker to hold any work on it until I answer again.", now),
  };
}

/**
 * Whether the owner's stamp "seen, I'm content" is offered on a closed question (7.6): on a close on the default and
 * on a moot withdrawal, by the kit's close kind (src/lib/kit/stats.ts), and not where the export already reads one.
 */
export function stampOffered(closeKind: string | null, stamped: boolean): boolean {
  return !stamped && (closeKind === "default" || closeKind === "moot");
}

/**
 * The closed questions the chips leave (7.6): HIDDEN holds close kinds and "stamped"; a question whose kind is unknown
 * (no stats row) is never hidden by a kind. Nothing is hidden at first.
 */
export function chipsLeave<Q extends { number: number }>(
  qs: Q[],
  kindOf: (n: number) => string | null,
  stamped: (n: number) => boolean,
  hidden: ReadonlySet<string>,
): Q[] {
  return qs.filter((q) => {
    if (hidden.has("stamped") && stamped(q.number)) return false;
    const k = kindOf(q.number);
    return k === null || !hidden.has(k);
  });
}

/**
 * The closed questions a search leaves (7.6's search box): every word of TEXT must match, case ignored. A word of
 * digits, with or without a leading `#`, matches the question's number exactly or a word of its title; any other word
 * matches inside the title. Blank text leaves all. Applied after the chips, so the two narrow together.
 */
export function searchLeaves<Q extends { number: number; title: string }>(qs: Q[], text: string): Q[] {
  const words = text.toLowerCase().split(/\s+/).filter((w) => w !== "" && w !== "#");
  if (words.length === 0) return qs;
  return qs.filter((q) => {
    const title = q.title.toLowerCase();
    return words.every((w) => {
      const n = /^#?(\d+)$/.exec(w);
      if (n) return q.number === Number(n[1]) || title.includes(n[1]!);
      return title.includes(w);
    });
  });
}
