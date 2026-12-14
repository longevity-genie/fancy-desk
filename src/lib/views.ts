/**
 * The question pages' own logic, read from the kit's reading (src/lib/kit/, the export's keys) and never from the
 * question's text: which tab a question is on, which day of the Deadlines page it falls on, and whether a
 * "Mark as done" may still be posted. The desk front specification's sections 7.1 to 7.5.
 */

import { EPIC_KINDS, INBOX_LABEL, type IssueNode, toQuestion } from "./kit/forge";

/** The question pages, as the hash names them (`#/t/<tab>`). */
export const TABS = ["needs", "deadlines", "blocking", "open", "moves", "conflicts", "epics", "closed", "stats", "all"] as const;
export type Tab = (typeof TABS)[number];

/** What these pages read of one question of the kit's export. */
export interface KitQuestion {
  number: number;
  bucket: string;
  category: string;
  default_at: string | null;
  answer_day: string | null;
  /** the Deadline field as a date (YYYY-MM-DD), null for none */
  deadline: string | null;
  move_done: unknown;
}

/**
 * The tab a question is on (7.2, 7.4, 7.5): a conflict on Conflicts, a standing move on Your moves, and a move the
 * person finished while it settles stays there, marked done, never back on the decisions; every other open question
 * on Blocking or Open by the kit's own `category`, never by reading its Blocks field.
 */
export function tabOf(q: Pick<KitQuestion, "bucket" | "category" | "move_done">): "blocking" | "open" | "moves" | "conflicts" {
  if (q.bucket === "conflict") return "conflicts";
  if (q.bucket === "your move" || (q.bucket === "settling" && q.move_done != null)) return "moves";
  return q.category === "blocking" ? "blocking" : "open";
}

/** A date (YYYY-MM-DD) as the desk's time zone has it at INSTANT. */
export function localDate(instant: string | number, tz: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(new Date(instant));
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** The next calendar date after DAY (YYYY-MM-DD). */
export function nextDay(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** An instant as the person reads it in the desk's time zone: "Fri 21 Nov, 22:00". */
export function whenLocal(instant: string, tz: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(instant));
}

/**
 * The day a question waiting on the person needs their answer by: the kit's `answer_day` (its default's day, or the
 * evening before when the default falls in the person's quiet hours), else the local date of `default_at` in the
 * desk's zone; null when it has no default instant.
 */
export function dueDay(q: Pick<KitQuestion, "default_at" | "answer_day">, tz: string): string | null {
  if (q.answer_day) return q.answer_day;
  return q.default_at ? localDate(q.default_at, tz) : null;
}

/**
 * The Deadlines page (7.1): the questions waiting on the person whose default takes effect today or tomorrow, each
 * once, the earliest default first. TODAY is the person's day (the kit's `waking_day`, else today's local date); one
 * whose day already passed is still today's (the mover closes it at its next tick), marked by `overdue`.
 */
export function deadlineDays<Q extends KitQuestion>(
  questions: Q[],
  today: string,
  tz: string,
): { today: Q[]; tomorrow: Q[]; overdue: Set<number> } {
  const tomorrow = nextDay(today);
  const out = { today: [] as Q[], tomorrow: [] as Q[], overdue: new Set<number>() };
  const waiting = questions
    .filter((q) => q.bucket === "waiting" && q.default_at)
    .sort((a, b) => Date.parse(a.default_at!) - Date.parse(b.default_at!) || a.number - b.number);
  for (const q of waiting) {
    const day = dueDay(q, tz)!;
    if (day <= today) {
      out.today.push(q);
      if (day < today) out.overdue.add(q.number);
    } else if (day === tomorrow) out.tomorrow.push(q);
  }
  return out;
}

/** One entry of the Needs you page: a question, the instant it is due by (null: no cutoff), and what that instant is. */
export interface NeedEntry<Q> {
  q: Q;
  at: string | null;
  label: "Default stands at" | "Deadline ends" | "Cutoff passed" | "No cutoff listed";
}

/**
 * The cutoff of a standing move: the kit's `default_at` when it gives one, else 00:00 UTC on the day after its written
 * deadline (the kit's own rule for a deadline's end), else none. Never computed from a term: the kit does that.
 */
export function moveCutoff(q: Pick<KitQuestion, "default_at" | "deadline">): { at: string; label: "Default stands at" | "Deadline ends" } | null {
  if (q.default_at) return { at: q.default_at, label: "Default stands at" };
  if (q.deadline && /^\d{4}-\d{2}-\d{2}$/.test(q.deadline)) return { at: `${nextDay(q.deadline)}T00:00:00Z`, label: "Deadline ends" };
  return null;
}

/**
 * The Needs you page: the decisions of Deadlines (today and tomorrow, as `deadlineDays` places them) and every
 * outstanding move of the person's, each once. A move whose cutoff is still ahead and falls today or tomorrow joins
 * that day; any other (its cutoff passed, none listed, or after tomorrow) goes under Other moves, never dropped, since
 * a move waits on the person until they do it. A move already marked done is not shown. NOW is the read's instant.
 */
export function needsYou<Q extends KitQuestion>(
  questions: Q[],
  today: string,
  tz: string,
  now: number,
): { today: NeedEntry<Q>[]; tomorrow: NeedEntry<Q>[]; other: NeedEntry<Q>[]; overdue: Set<number> } {
  const d = deadlineDays(questions, today, tz);
  const decision = (q: Q): NeedEntry<Q> => ({ q, at: q.default_at, label: "Default stands at" });
  const out = { today: d.today.map(decision), tomorrow: d.tomorrow.map(decision), other: [] as NeedEntry<Q>[], overdue: d.overdue };
  const tomorrow = nextDay(today);
  for (const q of questions) {
    if (q.bucket !== "your move") continue;
    const c = moveCutoff(q);
    if (c === null) {
      out.other.push({ q, at: null, label: "No cutoff listed" });
      continue;
    }
    if (Date.parse(c.at) <= now) {
      out.other.push({ q, at: c.at, label: "Cutoff passed" });
      continue;
    }
    const own = q.answer_day ?? localDate(c.at, tz);
    const day = own < today ? today : own;
    const entry: NeedEntry<Q> = { q, at: c.at, label: c.label };
    if (day === today) out.today.push(entry);
    else if (day === tomorrow) out.tomorrow.push(entry);
    else out.other.push(entry);
  }
  const byAt = (a: NeedEntry<Q>, b: NeedEntry<Q>) =>
    (a.at === null ? 1 : 0) - (b.at === null ? 1 : 0) || (a.at !== null && b.at !== null ? Date.parse(a.at) - Date.parse(b.at) : 0) || a.q.number - b.q.number;
  out.today.sort(byAt);
  out.tomorrow.sort(byAt);
  out.other.sort(byAt);
  return out;
}

/**
 * Whether the owner's `**Done:**` may still be posted (7.5), read from the issue as it stands now: null when it may,
 * else why not. ISSUE is the question's issue among the desk's open issues, undefined when it is no longer open; SHOWN
 * is the move the page showed. A move ended, taken back or changed since it was shown, a withdrawn question or a
 * closed one is refused; a failed read never reaches here (the caller says it as unknown).
 */
export function doneRefusal(issue: IssueNode | undefined, owner: string, secretary: string | null, shown: string): string | null {
  if (issue === undefined) return "the question is no longer open";
  const q = toQuestion(issue, owner, secretary);
  if (q.withdrawn()) return "its asker withdrew the question";
  const move = q.move();
  if (move === null) return "the move has ended or was taken back since it was shown";
  if (move !== shown) return "its asker changed the move since it was shown";
  return null;
}

/** A person's colour on the Conflicts page, the same on every load (7.4): a hue from their name. */
export function hueOf(name: string): number {
  let h = 0;
  for (const c of name.toLowerCase()) h = (h * 31 + c.codePointAt(0)!) % 360;
  return h;
}

/** What the Epics page reads of one epic of the kit's export (`epics[]`). */
export interface KitEpic {
  number: number;
  kind: string;
  state: string;
  repo: string | null;
  open: number;
  total: number | null;
  children: number[];
  children_why: string;
}

/**
 * The kinds the Epics page offers (7.3): each kind the desk's epics carry, read from the data, never a fixed list;
 * and build plans and interviews even at zero, as the specification asks. Sorted, so the menu never reorders.
 */
export function epicKinds(epics: Pick<KitEpic, "kind">[]): string[] {
  return [...new Set([...epics.map((e) => e.kind), "build", "interview"])].sort();
}

/** The Epics page's combined choice (7.3): every kind but retros and dreams, the work epics. */
export const BUT_RETRO_DREAM = "but-retro-dream";

/**
 * The open epics a kind (null: all; BUT_RETRO_DREAM: every kind but retros and dreams) and a project (null: all) leave,
 * oldest first as the export lists them.
 */
export function epicsShown<E extends Pick<KitEpic, "kind" | "state" | "repo">>(epics: E[], kind: string | null, project: string | null): E[] {
  const fits = (k: string) => kind === null || (kind === BUT_RETRO_DREAM ? k !== "retro" && k !== "dream" : k === kind);
  return epics.filter((e) => e.state === "open" && fits(e.kind) && (project === null || e.repo === project));
}

/** How many of an epic's questions are open of how many: unknown, said so, where the forge did not count them. */
export function epicCount(e: Pick<KitEpic, "open" | "total">): string {
  return `${e.open} open of ${e.total === null ? "an unknown number" : e.total}`;
}

/**
 * Whether a closed issue of the desk is a question for the Closed page (7.6): never an epic (any kind the kit reads,
 * build plans and interviews too) and never an inbox submission (an issue labelled with an inbox kind and no
 * question routing), as the kit's own reading keeps both apart.
 */
export function isClosedQuestion(labels: string[]): boolean {
  if (labels.some((l) => EPIC_KINDS.includes(l))) return false;
  const routed = labels.some((l) => l.startsWith("repo:") || l.startsWith("seat:"));
  const inbox = labels.some((l) => l.startsWith("inbox:") && l !== INBOX_LABEL);
  return routed || !inbox;
}
