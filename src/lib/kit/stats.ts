/**
 * The desk's stats as one JSON document (classes/desk/stats.py --json, schema 1): the figures the kit computes once,
 * and one row per question, open or closed, for a reader counting for itself. When the forge cannot be read it is
 * `{"unknown": why}` alone, the kit's exit 3.
 *
 * Ported from agent-seat-blueprints (MIT License, Copyright (c) 2026 winternewt); see docs/KIT_PORT.md.
 */

import {
  ago,
  bucket,
  lineEvents,
  loadDesk,
  loadOrder,
  NotADesk,
  parseWhen,
  pyStr,
  termAt,
  wallClock,
  type Desk,
  type Question,
} from "./deskfile";
import { relayed, type DeskSource } from "./export";
import { epicKind, EPIC_KINDS, ForgeError, questionNodes, secretaryOf, toQuestion, withParents, type IssueNode } from "./forge";
import { FORMULAS, orderQuestions, score } from "./priority";
import { DAY_MS, days, iso, isoDate, PyValueError, repr, strftime } from "./py";
import { readConfig } from "./toml";

const MIN_DAY_OLD = 10; // questions over a day old before "answered within 24 h" is shown
const SITTING_GAP = 45 * 60_000; // relayed answers further apart than this are two sittings (RM59)
const FATIGUE_DAYS = 30;
const HOURLY_FROM = 50; // own answers before the hour histogram goes from 3-hour bins to hourly
const STUCK_DAYS = 7;
const WITHDRAWN_REASONS = ["moot", "default applied", "decided elsewhere"] as const;
const WITHDRAWN_AS: Record<string, string> = {
  "default applied": "on the default",
  moot: "withdrawn: moot",
  "decided elsewhere": "withdrawn: decided elsewhere, the words not on the desk",
};

/** Every way a question closes, in the order the pages show them, with the short key a reader colours by (D198). */
export const CLOSE_REASONS: Record<string, string> = {
  "answered by you": "you",
  "answered by someone else": "someone",
  "on the default": "default",
  "withdrawn: moot": "moot",
  "withdrawn: decided elsewhere, the words not on the desk": "elsewhere",
  withdrawn: "withdrawn",
  "withdrawal retracted": "retracted",
  "closed by hand": "hand",
  "answer retracted": "retracted",
};

export type StatsDoc = Record<string, unknown>;
export interface StatsResult {
  doc: StatsDoc;
  status: 0 | 3;
  warnings: string[];
}

function withdrawnReason(why: string): string | null {
  const low = why.trim().toLowerCase();
  return WITHDRAWN_REASONS.find((r) => low.startsWith(r + ":")) ?? null;
}

/** How an open question stands, as queue.py sorts it: withdrawn is settling, unfinished waits, a conflict is a contest. */
function kind(q: Question, owner: string): string {
  const b = bucket(q, owner);
  return ({ withdrawn: "settling", unfinished: "waiting", conflict: "contested" } as Record<string, string>)[b] ?? b;
}

function closeLabel(q: Question): string {
  return (q.last("closed") ?? "").split(",")[0]!.trim();
}

function answeredBy(q: Question, owner: string): string {
  const by = q.answerer(owner);
  return !by || by.trim().toLowerCase() === owner.toLowerCase() ? "answered by you" : "answered by someone else";
}

export function howClosed(q: Question, owner: string): string {
  const reason = closeLabel(q);
  if (reason === "answered") return q.answerRetracted() ? "answer retracted" : answeredBy(q, owner);
  if (!reason || reason === "by hand") return "closed by hand";
  if (reason === "withdrawn") {
    if (q.decidedAfterWithdrawal()) return answeredBy(q, owner);
    if (q.has("withdrawal retracted") && !q.withdrawn()) return "withdrawal retracted";
    const said = withdrawnReason(q.last("withdrawn") ?? "");
    if (said) return WITHDRAWN_AS[said]!;
  }
  return ({ default: "on the default", withdrawn: "withdrawn" } as Record<string, string>)[reason] ?? `other (${reason})`;
}

export function closeKind(reason: string | null): string | null {
  return reason === null ? null : (CLOSE_REASONS[reason] ?? "other");
}

function closeLine(q: Question, reason: string): string | null {
  if (reason === "answer retracted") return `**Answer retracted:** ${q.last("answer retracted") ?? ""}`.trimEnd();
  if (reason === "withdrawal retracted") return `**Withdrawal retracted:** ${q.last("withdrawal retracted") ?? ""}`.trimEnd();
  if (closeLabel(q) === "withdrawn" && q.has("withdrawn") && !reason.startsWith("answered")) {
    return `**Withdrawn:** ${q.last("withdrawn") ?? ""}`.trimEnd();
  }
  return null;
}

/** zip(events, times), as Python's zip: as long as the shorter. */
function zipped(q: Question): [string, number][] {
  const n = Math.min(q.events.length, q.times.length);
  return Array.from({ length: n }, (_, i) => [q.events[i]![0], q.times[i]!]);
}

function closedAt(q: Question): number | null {
  const ev = [...q.events].reverse();
  const ts = [...q.times].reverse();
  for (let i = 0; i < Math.min(ev.length, ts.length); i++) if (ev[i]![0] === "closed") return ts[i] ?? null;
  return null;
}

function firstAnswer(q: Question): number | null {
  return zipped(q).find(([k]) => k === "answer")?.[1] ?? null;
}

function moveOverdue(q: Question, now: number): number | null {
  if (q.move() === null) return null;
  let since: number | null;
  if (q.deadline !== null) since = (q.deadline + 1) * DAY_MS - 0.001; // dt.time.max on the deadline, UTC
  else {
    const moves = zipped(q).filter(([k]) => k === "your move");
    since = moves.length ? moves[moves.length - 1]![1] : null;
  }
  return since ? days(now - since) : null;
}

const handleNum = (q: Question): number | string => {
  const h = q.handle.replace(/^#+/, "");
  return /^\d+$/.test(h) ? Number(h) : q.handle;
};

/** A Counter's most_common(): by count, ties in first-seen order. */
function mostCommon(items: string[]): [string, number][] {
  const c = new Map<string, number>();
  for (const x of items) c.set(x, (c.get(x) ?? 0) + 1);
  return [...c.entries()].sort((a, b) => b[1] - a[1]);
}

function counter(items: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const x of items) out[x] = (out[x] ?? 0) + 1;
  return out;
}

/** The person's zone from person.toml; UTC, said aloud, when it will not resolve. */
function zone(desk: Desk, warn: (s: string) => void): string {
  try {
    const tz = desk.person["person"]?.["timezone"];
    if (tz === undefined) throw new Error("'timezone'");
    new Intl.DateTimeFormat("en-US", { timeZone: pyStr(tz) });
    return pyStr(tz);
  } catch (e) {
    warn(`cannot resolve the person's time zone (${(e as Error).message}); using UTC`);
    return "UTC";
  }
}

/** Recover a carried Asked if finish stopped early; the forge fills a missing or bad Asked with createdAt (kit v0.1.413). */
function filing(q: Question): [number | null, "asked" | "created" | null] {
  if (q.asked !== null) return [q.asked, "asked"];
  const raw = (q.raw ?? {}) as Record<string, unknown>;
  const created = typeof raw["createdAt"] === "string" ? (raw["createdAt"] as string) : "";
  let asked = q.fields["asked"] ?? "";
  if (asked === created) {
    // only the original body tells an explicit equal date from the forge's substitution
    const fields: Record<string, string> = {};
    for (const line of String(raw["body"] ?? "").split(/\r\n|\r|\n/)) for (const [k, v] of lineEvents(line)) fields[k] = v;
    asked = fields["asked"] ?? "";
  }
  for (const [value, source] of [[asked, "asked"], [created, "created"]] as const) {
    try {
      return [parseWhen(value), source];
    } catch (e) {
      if (!(e instanceof PyValueError) && !(e instanceof RangeError)) throw e;
    }
  }
  return [null, null];
}

const filedAt = (q: Question): number | null => filing(q)[0];

function age(q: Question, now: number): string {
  const [filed, source] = filing(q);
  if (filed === null) return "age unknown";
  const span = ago(now - filed);
  return source === "created" ? `${span} since creation` : span;
}

/** The owner's reaction names; a malformed entry or a partial list is unknown (stats.owner_reactions). */
function ownerReactions(connection: unknown, owner: string): string[] | "unknown" {
  const c = connection as { nodes?: unknown; totalCount?: unknown } | null;
  const nodes = c && typeof c === "object" ? c.nodes : undefined;
  if (!Array.isArray(nodes) || c!.totalCount !== nodes.length) return "unknown";
  const mine: string[] = [];
  for (const node of nodes) {
    if (node && typeof node === "object" && "user" in node && node.user === null) continue;
    const login = node?.user?.login;
    const content = node?.content;
    if (typeof login !== "string" || typeof content !== "string" || !login || !content) return "unknown";
    if (login.toLowerCase() === owner.toLowerCase()) mine.push(content);
  }
  return mine;
}

function figures(desk: Desk, openQs: Question[], closedQs: Question[], epics: IssueNode[], orderText: string | null,
  reposText: string | null, now: number, tz: string): Record<string, unknown> {
  const local = (t: number) => wallClock(t, tz);
  const f: Record<string, unknown> = { when: strftime(local(now).wall, "%Y-%m-%d %H:%M"), tz };
  const every = [...openQs, ...closedQs];
  f["filed"] = every.length;
  f["open"] = openQs.length;
  f["closed"] = closedQs.length;
  const ek = counter(epics.map((i) => epicKind(i)));
  f["epics"] = Object.fromEntries(EPIC_KINDS.map((k) => [k, ek[k] ?? 0]));
  f["split"] = mostCommon(closedQs.map((q) => howClosed(q, desk.owner)));
  const kinds = counter(openQs.map((q) => kind(q, desk.owner)));
  f["kinds"] = kinds;
  const since = (q: Question): number | null => {
    const ts = [q.changed, filedAt(q), ...q.remarks.map(([t]) => t)].filter((t): t is number => Boolean(t));
    return ts.length ? Math.max(...ts) : null;
  };
  const stuck: [number | string, string, number][] = [];
  for (const q of openQs) {
    if (kind(q, desk.owner) !== "with its asker") continue;
    const s = since(q);
    if (s && days(now - s) >= STUCK_DAYS) stuck.push([handleNum(q), `${q.repo}/${q.seat}`, days(now - s)]);
  }
  f["stuck"] = stuck.sort((a, b) => b[2] - a[2]);
  const moves: [number | string, string, number][] = [];
  for (const q of openQs) {
    const d = moveOverdue(q, now);
    if (d !== null && d >= STUCK_DAYS) moves.push([handleNum(q), `${q.repo}/${q.seat}`, d]);
  }
  f["moves"] = moves.sort((a, b) => b[2] - a[2]);

  const waiting = openQs.filter((q) => kind(q, desk.owner) === "waiting");
  const formula = pyStr(desk.person["priority"]?.["formula"] ?? "sets");
  const why = (FORMULAS as readonly string[]).includes(formula)
    ? ""
    : `[priority] formula ${repr(formula)} is none of ${[...FORMULAS].sort().join(", ")}`;
  const nxt = why
    ? []
    : orderQuestions(waiting.map((q) => [score(q, now), q]), loadOrder(orderText, reposText), now, formula).slice(0, 3);
  f["unordered"] = why && waiting.length ? why : "";
  f["next"] = nxt.map(([s, q]) => [
    s ? `P${s[0]}` : "P?",
    age(q, now),
    `${q.repo}/${q.seat}`,
    `https://github.com/${desk.issues}/issues/${q.handle.replace(/^#+/, "")}`,
  ]);

  const today = local(now).day;
  const filed = counter(every.map(filedAt).filter((t): t is number => t !== null).map((t) => String(local(t).day)));
  const shut = counter(closedQs.map(closedAt).filter((t): t is number => Boolean(t)).map((t) => String(local(t).day)));
  f["days"] = Array.from({ length: 7 }, (_, i) => today - (6 - i)).map((d) => [isoDate(d), filed[d] ?? 0, shut[d] ?? 0]);

  const yours = every.flatMap((q) => q.answerLog.filter(([, , theirs]) => theirs).map(([t, wrote]) => [local(t), wrote] as const));
  f["answers"] = yours.length;
  f["relayed"] = yours.filter(([, wrote]) => !wrote).length;
  const width = yours.length >= HOURLY_FROM ? 1 : 3;
  const hours = counter(yours.map(([t]) => String(Math.floor(Math.floor(t.ms / 3_600_000) / width))));
  const p2 = (n: number) => String(n).padStart(2, "0");
  f["hours"] = Array.from({ length: 24 / width }, (_, b) => [`${p2(b * width)}-${p2((b + 1) * width)}`, hours[b] ?? 0]);

  // the mover's own reading, deskfile.term_at: a Term of 0 days counts (kit #1206, from v0.1.370)
  // as in deskfile.final, only a complete question can default; its term starts at visibility (kit v0.1.413)
  const ends = (q: Question): number | null => {
    if (q.problem) return null;
    try {
      return termAt(q, desk.timers);
    } catch (e) {
      if (e instanceof PyValueError || e instanceof RangeError) return null; // no readable creation or release time
      throw e;
    }
  };
  const live = openQs.filter((q) => ["waiting", "with its asker"].includes(kind(q, desk.owner)));
  const soon = live
    .map((q) => [ends(q), q.handle] as const)
    .filter((x): x is readonly [number, string] => x[0] !== null && x[0] <= now + 7 * DAY_MS)
    .sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  f["soon"] = soon.map(([t, h]) => [iso(t), h]);
  f["blocking"] = live.filter((q) => q.blocked).map((q) => q.handle);

  const marks = every
    .flatMap((q) => q.took.filter(([t]) => now - t <= FATIGUE_DAYS * DAY_MS))
    .sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  const sittings: [number, string][][] = [];
  const thirds = [[0, 0], [0, 0], [0, 0]];
  for (const [t, took] of marks) {
    const cur = sittings[sittings.length - 1];
    if (!cur || t - cur[cur.length - 1]![0] > SITTING_GAP) sittings.push([]);
    sittings[sittings.length - 1]!.push([t, took]);
  }
  const counted = sittings.filter((s) => s.length >= 3);
  for (const s of counted) {
    s.forEach(([, took], i) => {
      const third = thirds[Math.min(2, Math.floor((3 * i) / s.length))]!;
      third[0]! += took === "recommended" ? 1 : 0;
      third[1]! += 1;
    });
  }
  f["fatigue"] = marks.length ? [thirds, counted.length, sittings.length - counted.length] : null;

  const old = every
    .map((q) => [q, filedAt(q)] as const)
    .filter((x): x is readonly [Question, number] => x[1] !== null && now - x[1] > DAY_MS && !x[0].withdrawn());
  f["within"] = null;
  if (old.length >= MIN_DAY_OLD) {
    const fast = old.filter(([q, t]) => {
      const a = firstAnswer(q);
      return a !== null && a - t <= DAY_MS;
    }).length;
    f["within"] = [fast, old.length];
  }
  return f;
}

function row(q: Question, desk: Desk, open: boolean): Record<string, unknown> {
  const n = Number(q.handle.replace(/^#+/, ""));
  const raw = (q.raw ?? {}) as Record<string, unknown>;
  const reason = open ? null : howClosed(q, desk.owner);
  const label = closeLabel(q);
  const [filed, source] = filing(q);
  return {
    number: n,
    url: (raw["url"] as string) || `https://github.com/${desk.issues}/issues/${n}`,
    title: q.title,
    repo: q.repo,
    seat: q.seat,
    severity: q.fields["severity"] ?? "",
    tag: q.fields["tag"] ?? "",
    state: open ? "open" : "closed",
    bucket: open ? bucket(q, desk.owner) : null,
    created: raw["createdAt"] || null,
    filed: iso(filed),
    filed_source: source,
    closed_at: iso(closedAt(q)),
    close_reason: reason,
    close_kind: closeKind(reason),
    close_label: open || label === "" || label === "by hand" ? null : `closed:${label}`,
    close_line: open ? null : closeLine(q, reason!),
    first_answer: iso(firstAnswer(q)),
    withdrawn: q.withdrawn(),
    answers: q.answerLog.map(([at, wrote, theirs]) => [iso(at), wrote, theirs]),
  };
}

/** The stats document stats.py --json prints, from what a desk source serves. */
export async function buildStats(src: DeskSource, now: number): Promise<StatsResult> {
  const warnings: string[] = [];
  const warn = (s: string) => warnings.push(`stats.py: ${s}`);
  const unknown = (why: string): StatsResult => ({ doc: { unknown: why }, status: 3, warnings });
  let desk: Desk;
  try {
    desk = loadDesk(await src.file("person.toml"), src.where, warn);
  } catch (e) {
    if (e instanceof NotADesk) return unknown(`unknown: ${e.message}`);
    if (e instanceof ForgeError) return unknown(`unknown: the desk's issues cannot be read (${e.message})`);
    throw e;
  }
  if (desk.contract !== 2) return unknown("unknown: stats read a desk kept on issues (data contract 2); this one is on files");
  const epics: IssueNode[] = [];
  const openQs: Question[] = [];
  const closedQs: Question[] = [];
  let orderText: string | null;
  let reposText: string | null;
  let deskId: unknown = null;
  try {
    const [openRaw, closedRaw] = await Promise.all([src.issues(desk.issues, "OPEN"), src.issues(desk.issues, "CLOSED")]);
    const filled = withParents(openRaw, closedRaw);
    // one issue once: where both states hold it, the later update (forge.copy_nodes)
    const all = [...filled.open, ...filled.closed];
    const late = new Map<number, IssueNode>();
    for (const n of all) {
      const k = late.get(n.number);
      if (!k || (n.updatedAt ?? "") > (k.updatedAt ?? "")) late.set(n.number, n);
    }
    let blueprints: string | null = null;
    try {
      blueprints = await src.file(".blueprints.toml");
    } catch (e) {
      if (!(e instanceof ForgeError)) throw e;
    }
    const secretary = secretaryOf(blueprints);
    // the desk's own id, null where its table cannot say (kit v0.1.408)
    try {
      deskId = blueprints === null ? null : (readConfig(blueprints)["repo"]?.["id"] ?? null);
    } catch (e) {
      if (!(e instanceof PyValueError)) throw e;
    }
    for (const issue of questionNodes(all.filter((n) => late.get(n.number) === n), epics)) {
      const q = toQuestion(issue, desk.owner, secretary);
      if (issue.state === "CLOSED") closedQs.push(q);
      else if (q.repo && q.seat) openQs.push(q);
    }
    [orderText, reposText] = await Promise.all([src.file("order.toml"), src.file("repos.toml")]);
  } catch (e) {
    if (e instanceof ForgeError) return unknown(`unknown: the desk's issues cannot be read (${e.message})`);
    if (e instanceof PyValueError) return unknown(`unknown: ${e.message}`);
    throw e;
  }
  const tz = zone(desk, warn);
  const f = figures(desk, openQs, closedQs, epics, orderText, reposText, now, tz);
  // D202: reactions bypass the kept copy; the export's thumbs-up read omits the other kinds (kit v0.1.413)
  let reactions = new Map<number, unknown>();
  if (closedQs.length) {
    try {
      if (!src.allReactions) throw new ForgeError("this source does not read them");
      reactions = await src.allReactions(desk.issues, "CLOSED");
    } catch (e) {
      if (!(e instanceof ForgeError)) throw e;
      warn(`unread reactions unknown (${e.message})`);
    }
  }
  const rows = [
    ...openQs.map((q) => row(q, desk, true)),
    ...closedQs.map((q) => {
      const item = row(q, desk, false);
      item["reactions"] = reactions.has(item["number"] as number) ? ownerReactions(reactions.get(item["number"] as number), desk.owner) : "unknown";
      item["context_count"] = (q.raw as Record<string, unknown> | null)?.["comments"] ? relayed([q]).length : "unknown";
      return item;
    }),
  ];
  return { doc: { schema: 1, generated: iso(now), figures: f, rows, desk: deskId }, status: 0, warnings };
}
