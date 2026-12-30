/**
 * A desk's questions as the kit reads them (classes/desk/deskfile.py, data contract 2 only): the bold event lines,
 * a question's state (its bucket), its category, the desk's settings, the project order, and the few spans and
 * versions the export prints. Decides nothing the kit does not.
 *
 * Ported from agent-seat-blueprints (MIT License, Copyright (c) 2026 winternewt); see docs/KIT_PORT.md.
 */

import {
  dateFromIso,
  datetimeFromIso,
  DAY_MS,
  dayOf,
  days,
  PyValueError,
  repr,
  rstrip,
  squash,
  strip,
} from "./py";
import { readConfig, type Config, type Value } from "./toml";

export type Event = [string, string];

export const PARTIAL_RE_SRC = String.raw`\*\*Answer \(items? (\d+(?:\s*,\s*\d+)*)\):\*\*`;
const FORM_ITEMS_RE = /<!--\s*form:items\s+(\d+)\s*-->/;
/** An answer retraction opens its own line and quotes the person's words; other fields can share a line (deskfile.ANSWER_RETRACTION). */
const ANSWER_RETRACTION = /^\*\*Answer retracted:\*\*\s*(.*)$/i;
/** A tracker link an `**Upstream:**` line records (deskfile.UPSTREAM_URL): GitLab allows nested groups; a path
 * component is never "." or "..". */
const PROJECT_PART = String.raw`(?!\.{1,2}/)[A-Za-z0-9._-]+`;
const UPSTREAM_URL_SRC =
  String.raw`https://(?:github\.com/${PROJECT_PART}/${PROJECT_PART}/(?:issues|pull)/[1-9][0-9]*(?:#issuecomment-[0-9]+)?` +
  String.raw`|gitlab\.com/(?:${PROJECT_PART}/)+${PROJECT_PART}/-/(?:issues|merge_requests)/[1-9][0-9]*(?:#note_[0-9]+)?` +
  String.raw`|codeberg\.org/${PROJECT_PART}/${PROJECT_PART}/(?:issues|pulls)/[1-9][0-9]*(?:#issuecomment-[0-9]+)?)`;
/** A whole line recording a post on another project (deskfile.UPSTREAM_LINE, read with `fullmatch`). */
const UPSTREAM_LINE = new RegExp(String.raw`^\*\*Upstream:\*\*[ \t]+(` + UPSTREAM_URL_SRC + String.raw`)[ \t]*$`);
/** A bold key's opening, never an answer retraction's or an Upstream's (deskfile.FIELD_OPEN, its
 * `(?i:answer retracted|upstream)` spelled out). */
const FIELD_OPEN = String.raw`\*\*(?!(?:[Aa][Nn][Ss][Ww][Ee][Rr] [Rr][Ee][Tt][Rr][Aa][Cc][Tt][Ee][Dd]|[Uu][Pp][Ss][Tt][Rr][Ee][Aa][Mm]) *:\*\*)`;
export const FIELD_RE = () =>
  new RegExp(FIELD_OPEN + String.raw`([A-Za-z][A-Za-z ]*):\*\*\s*(.*?)(?=\s*` + FIELD_OPEN + String.raw`[A-Za-z][A-Za-z ]*:\*\*|$)`, "g");
const PARTIAL_LINE = () =>
  new RegExp(PARTIAL_RE_SRC + String.raw`\s*(.*?)(?=\s*` + FIELD_OPEN + String.raw`[A-Za-z][A-Za-z ]*(?: \([^)]*\))?:\*\*|$)`, "g");
const ITEMS_VAL = /^\(items? (\d+(?:, \d+)*)\)(?: |$)/;

/** The items an answer or revision event answers: empty for one answering the whole question. */
export function itemsOf(value: string): Set<number> {
  const m = ITEMS_VAL.exec(value);
  return m ? new Set(m[1]!.split(", ").map(Number)) : new Set();
}

/** The items, or [null] for the whole question. */
function groupsOf(value: string): (number | null)[] {
  const s = itemsOf(value);
  return s.size ? [...s] : [null];
}

export function wordsOf(value: string): string {
  return value.replace(ITEMS_VAL, "");
}

/** Each bold `**Key:** value` of a line, in order, keys lowercased; a partial answer as ("answer", "(items 1, 3) …"). */
export function lineEvents(line: string): Event[] {
  const upstream = UPSTREAM_LINE.exec(line);
  if (upstream) return [["upstream", upstream[1]!]];
  const retraction = ANSWER_RETRACTION.exec(line);
  if (retraction) return [["answer retracted", retraction[1]!.trim()]];
  const found: [number, string, string][] = [];
  for (const f of line.matchAll(FIELD_RE())) {
    found.push([f.index, f[1]!.trim().toLowerCase(), strip(rstrip(f[2]!.trim(), "."))]);
  }
  for (const p of line.matchAll(PARTIAL_LINE())) {
    const ns = [...new Set(p[1]!.split(",").map((x) => Number(x.trim())))].sort((a, b) => a - b);
    const head = `(${ns.length > 1 ? "items" : "item"} ${ns.join(", ")})`;
    found.push([p.index, "answer", `${head} ${strip(rstrip(p[2]!.trim(), "."))}`.trim()]);
  }
  found.sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0));
  return found.map(([, k, v]) => [k, v]);
}

/** The answer events a retraction takes back (deskfile.ANSWER_KEYS). */
export const ANSWER_KEYS = ["answer", "answered by", "revised", "reconciled"];
export const EVENT_KEYS = [
  "answer retracted",
  "answer",
  "answered by",
  "revised",
  "withdrawn",
  "withdrawal retracted",
  "taken",
  "closed",
  "reply",
  "asked back",
  "update",
  "upstream",
  "your move",
  "your move retracted",
  "done",
  "reconciled",
  "conflict",
];
const RECONCILED_RE = /^(consensus|superset) of ([^:]*[^:\s]):\s*(\S.*)$/i;
const UNREAD = "(does not read) ";

export function reconciled(value: string): [string, string[], string] | null {
  const m = RECONCILED_RE.exec(squash(value));
  if (!m) return null;
  const who = m[2]!
    .split(/,|\band\b/)
    .map((w) => w.trim())
    .filter(Boolean);
  return who.length >= 2 ? [m[1]!.toLowerCase(), who, m[3]!.trim()] : null;
}

export function asEvents(pairs: Event[]): Event[] {
  const out: Event[] = [];
  for (const [k, v] of pairs) {
    const r = k === "reconciled" ? reconciled(v) : null;
    if (r) out.push(["reconciled", `${r[0]} of ${r[1].join(", ")}`], ["revised", r[2]]);
    else if (k === "reconciled") out.push([k, UNREAD + v]);
    else out.push([k, v]);
  }
  return out;
}

export const TIMER_DEFAULTS = { settle_minutes: 15, veto_hours: 48, term_days: 30 };
export type Timers = typeof TIMER_DEFAULTS;
export const CONTRACT = 2;
const READS = [1, 2];
/** The desk template the kit at the pinned version ships with (deskfile.TEMPLATE). */
export const TEMPLATE = "2.44";

export class NotADesk extends Error {
  /** Keeps local paths and parser output out of status lines. */
  get display(): string {
    return this.message.startsWith("no desk is configured") ? "no desk is configured" : "check the desk configuration in person.toml";
  }
}

export interface Desk {
  owner: string;
  timers: Timers;
  contract: number;
  issues: string;
  template: string;
  /** person.toml, read */
  person: Config;
}

/** person.toml read as load_desk reads it. `warn` hears what load_desk says on stderr. */
export function loadDesk(personText: string | null, where: string, warn: (s: string) => void = () => {}): Desk {
  let conf: Config;
  try {
    if (personText === null) throw new PyValueError("[Errno 2] No such file or directory");
    conf = readConfig(personText);
  } catch (e) {
    throw new NotADesk(`${where} is not a readable desk (person.toml: ${(e as Error).message})`);
  }
  let contract: Value | undefined = conf["desk"]?.["contract"];
  if (contract === undefined) {
    warn("person.toml names no [desk] contract; reading it as contract 1");
    contract = 1;
  }
  if (typeof contract !== "number") {
    throw new NotADesk(`${where}/person.toml: [desk] contract must be a number, not ${pyValue(contract)}`);
  }
  if (contract > CONTRACT) {
    throw new NotADesk(
      `${where} follows desk data contract ${contract}; this kit reads contract ${CONTRACT}. ` +
        `Update the kit before running its scripts on it`,
    );
  }
  if (!READS.includes(contract)) {
    throw new NotADesk(
      `${where} follows desk data contract ${contract}; this kit reads contracts ${READS[0]} to ${CONTRACT}. ` +
        `Restructure the desk first: PROTOCOL.md, "Contract changes"`,
    );
  }
  const owner = conf["person"]?.["owner"];
  if (typeof owner !== "string" || !owner) throw new NotADesk(`${where}/person.toml has no [person] owner`);
  const timers = { ...TIMER_DEFAULTS };
  for (const k of Object.keys(TIMER_DEFAULTS) as (keyof Timers)[]) {
    const v = conf["timers"]?.[k];
    if (typeof v === "number" && v >= 0) timers[k] = v;
    else warn(`person.toml sets no usable [timers] ${k}; using ${timers[k]}`);
  }
  const issues = conf["desk"]?.["issues"] ?? "";
  if (contract === 2 && !(typeof issues === "string" && /^[\w.-]+\/[\w.-]+$/.test(issues))) {
    throw new NotADesk(
      `${where}/person.toml: a contract 2 desk names its issues repository, [desk] issues = "<owner>/<name>"`,
    );
  }
  const template = conf["desk"]?.["template"] ?? "";
  return {
    owner,
    timers,
    contract,
    issues: contract === 2 ? (issues as string) : "",
    template: pyStr(template),
    person: conf,
  };
}

/** repr() of a TOML value, as Python writes it. */
export function pyValue(v: Value): string {
  return typeof v === "string" ? repr(v) : typeof v === "boolean" ? (v ? "True" : "False") : String(v);
}
/** str() of a TOML value, as Python writes it. */
export function pyStr(v: Value): string {
  return typeof v === "boolean" ? (v ? "True" : "False") : String(v);
}

export const INBOX_LABEL = "inbox:pending";

export const RECEIPT_UNKNOWN = "pending unknown: cannot verify the inbox receipt without the desk's secretary id";

/** One inbox entry as desk_inbox.parse records it: a file of the clone's inbox/, or a forge submission. */
export interface InboxEntry {
  file: string;
  source: "file" | "forge";
  url: string | null;
  kind: string;
  issue: number | null;
  from: string | null;
  to: string | null;
  showing: string;
  star: string;
  written: string;
  stuck: string;
  problem: string;
}

/** The questions an inbox entry holds the person's word on (deskfile.inbox_holds). */
export function inboxHolds(entry: InboxEntry): Set<number> {
  const out = new Set<number>();
  if (entry.source === "forge" && !["", RECEIPT_UNKNOWN].includes(entry.problem ?? "")) return out;
  const m = /^(\d+)-(answer|note)-/.exec(entry.file.slice(entry.file.lastIndexOf("/") + 1));
  if (m) out.add(Number(m[1]));
  if ((entry.kind === "answer" || entry.kind === "note") && entry.issue) out.add(entry.issue);
  if (entry.kind === "star") {
    for (const n of `${entry.showing} ${entry.star}`.matchAll(/#(\d+)\b/g)) out.add(Number(n[1]));
  }
  return out;
}

// --- the project order ---------------------------------------------------------------------------------------------

export interface Order {
  chain: string;
  rank: Map<string, number>;
  /** a day number */
  revisited: number | null;
  problem: string;
}

/** The ids of repos.toml's [repo.<id>] tables (deskfile.repo_ids). */
export function repoIds(conf: Config): Set<string> {
  return new Set(
    Object.keys(conf)
      .filter((k) => k.startsWith("repo."))
      .map((k) => k.slice(k.indexOf(".") + 1)),
  );
}

export function overlays(conf: Config): Map<string, boolean> {
  const out = new Map<string, boolean>();
  for (const [k, table] of Object.entries(conf)) {
    if (k.startsWith("repo.") && !k.slice(5).includes(".")) {
      const v = table["overlay"] ?? false;
      if (typeof v !== "boolean") throw new PyValueError(`repos.toml: [${k}] overlay must be true or false, not ${pyValue(v)}`);
      out.set(k.slice(5), v);
    }
  }
  return out;
}

export function follows(conf: Config): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, table] of Object.entries(conf)) {
    if (!(k.startsWith("repo.") && !k.slice(5).includes("."))) continue;
    const v = table["desk"] ?? false;
    if (typeof v !== "boolean") throw new PyValueError(`repos.toml: [${k}] desk must be true or false, not ${pyValue(v)}`);
    if (v) {
      const path = table["path"];
      if (typeof path !== "string" || !path) throw new PyValueError(`repos.toml: [${k}] desk = true needs the path of its clone`);
      out.set(k.slice(5), path);
    }
  }
  return out;
}

export function parseChain(chain: string, known: Set<string>): Map<string, number> {
  const tokens = chain.trim().split(/\s*([<>=])\s*/);
  let ids = tokens.filter((_, i) => i % 2 === 0);
  let ops = tokens.filter((_, i) => i % 2 === 1);
  if (ops.includes("<") && ops.includes(">")) throw new PyValueError("the chain mixes < and >; use one direction");
  if (ops.includes(">")) {
    ids = [...ids].reverse();
    ops = [...ops].reverse().map((o) => (o === ">" ? "<" : o));
  }
  const rank = new Map<string, number>();
  let level = 0;
  ids.forEach((rid, i) => {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(rid)) throw new PyValueError(`${repr(rid)} is not a repo id`);
    if (rank.has(rid)) throw new PyValueError(`${rid} appears twice`);
    if (!known.has(rid)) throw new PyValueError(`${rid} is not a [repo.<id>] in repos.toml`);
    if (i && ops[i - 1] === "<") level += 1;
    rank.set(rid, level);
  });
  return rank;
}

/**
 * order.toml read as load_order reads it: no file, or an empty chain, is no order (rank empty, no problem). REPOS is
 * repos.toml's text (null when there is none); a repos.toml that does not read makes the order's problem, as there.
 */
export function loadOrder(orderText: string | null, reposText: string | null): Order {
  const o: Order = { chain: "", rank: new Map(), revisited: null, problem: "" };
  if (orderText === null) return o;
  try {
    const conf = readConfig(orderText)["order"] ?? {};
    o.chain = pyStr(conf["chain"] ?? "").trim();
    const rv = pyStr(conf["revisited"] ?? "").trim();
    o.revisited = rv ? dateFromIso(rv) : null;
    if (o.chain) o.rank = parseChain(o.chain, reposText === null ? new Set() : repoIds(readConfig(reposText)));
  } catch (e) {
    if (!(e instanceof PyValueError)) throw e;
    o.rank = new Map();
    o.problem = e.message;
  }
  return o;
}

const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

/** The weekday the order is revisited on (0 is Monday), or null for daily (deskfile.revisit_day). */
export function revisitDay(person: Config, warn: (s: string) => void = () => {}): number | null {
  const v = pyStr(person["order"]?.["revisit"] ?? "daily").trim().toLowerCase();
  const m = /^weekly:(mon|tue|wed|thu|fri|sat|sun)$/.exec(v);
  if (m) return WEEKDAYS.indexOf(m[1]!);
  if (v !== "daily") warn(`person.toml [order] revisit = ${repr(v)} is neither "daily" nor "weekly:<mon..sun>"; revisiting daily`);
  return null;
}

/** Monday 0 … Sunday 6 of a day number (1970-01-01 was a Thursday). */
function weekday(day: number): number {
  return (((day + 3) % 7) + 7) % 7;
}

export function revisitDue(revisited: number | null, today: number, day: number | null): boolean {
  if (revisited === null) return true;
  if (day === null) return revisited !== today;
  return revisited < today - ((((weekday(today) - day) % 7) + 7) % 7);
}

/** The person's date in their time zone; UTC, said, when it does not resolve (deskfile.local_today). */
export function localToday(person: Config, now: number, warn: (s: string) => void = () => {}): number {
  try {
    const tz = person["person"]?.["timezone"];
    if (tz === undefined) throw new Error("'timezone'");
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: pyStr(tz),
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date(now));
    const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
    return Date.UTC(get("year"), get("month") - 1, get("day")) / DAY_MS;
  } catch (e) {
    warn(`cannot resolve the person's time zone (${(e as Error).message}); using UTC for 'today'`);
    return dayOf(now);
  }
}

/** A date (midnight UTC) or a date and time with its zone; a time without one is refused (deskfile.parse_when). */
export function parseWhen(s: string): number {
  s = s.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return datetimeFromIso(s).t;
  const { t, zoned } = datetimeFromIso(s.replaceAll("Z", "+00:00"));
  if (!zoned) throw new PyValueError(`time ${repr(s)} has no zone`, "time has no zone");
  return t;
}

// --- a question ----------------------------------------------------------------------------------------------------

/** One comment as the export shows it: created, edited, author, body, how it reads, the seat its post names. */
export type Comment = [number, number, string, string, string, string];

export class Question {
  rel: string;
  title = "";
  repo = "";
  seat = "";
  handle = "";
  fields: Record<string, string> = {};
  events: Event[] = [];
  problem = "";
  severity: number | null = null;
  blocked = false;
  /** a day number */
  deadline: number | null = null;
  asked: number | null = null;
  termDays: number | null = null;
  changed: number | null = null;
  times: number[] = [];
  held = false;
  /** last application of the held label, or creation for an initial hold */
  heldSince: number | null = null;
  /** last removal of the held label, on the server */
  released: number | null = null;
  closed = false;
  remarks: [number, string][] = [];
  answerLog: [number, boolean, boolean][] = [];
  took: [number, string][] = [];
  raw: Record<string, unknown> | null = null;
  comments: Comment[] = [];
  items: number | null = null;
  voices: [number, string, string][] = [];
  conflictPost: [number, string] | null = null;
  owner = "";
  /** each Done line the person posted, as "time\u0000text" (L206) */
  personDone = new Set<string>();
  /** issues: the --from tag of the seat that relayed the standing answer, "" for none; null for no answer standing */
  answerPoster: string | null = null;

  constructor(rel: string, init: Partial<Question> = {}) {
    this.rel = rel;
    Object.assign(this, init);
  }

  /** A carry keeps its original Asked date for priority. Silence starts when this desk could see it. */
  visibleAt(): number {
    if (this.released !== null) return this.released;
    const created = (this.raw as { createdAt?: string } | null)?.createdAt;
    return created ? parseWhen(created) : this.asked!;
  }

  get parts(): Set<number> {
    const out = new Set<number>();
    for (const [k, v] of this.events) if (k === "answer" || k === "revised") for (const n of itemsOf(v)) out.add(n);
    return out;
  }

  covered(): boolean {
    if (!this.items) return false;
    const p = this.parts;
    for (let i = 1; i <= this.items; i++) if (!p.has(i)) return false;
    return true;
  }

  answered(): boolean {
    return this.events.some(([k, v]) => (k === "answer" || k === "revised") && itemsOf(v).size === 0) || this.covered();
  }

  has(key: string): boolean {
    return this.events.some(([k]) => k === key);
  }

  withdrawn(): boolean {
    const said = this.events.filter(([k]) => k === "withdrawn" || k === "withdrawal retracted").map(([k]) => k);
    return said.length > 0 && said[said.length - 1] === "withdrawn";
  }

  move(): string | null {
    const moves = this.events.flatMap(([k], i) => (k === "your move" ? [i] : []));
    if (!moves.length) return null;
    const lastMove = moves[moves.length - 1]!;
    if (this.events.slice(lastMove + 1).some(([k]) => k === "done" || k === "your move retracted")) return null;
    return this.events[lastMove]![1];
  }

  /** The index of the Done that ended the last Your move, or null (deskfile.move_done, L206). */
  moveDone(): number | null {
    const moves = this.events.flatMap(([k], i) => (k === "your move" ? [i] : []));
    if (!moves.length) return null;
    const after: number[] = [];
    for (let i = moves[moves.length - 1]! + 1; i < this.events.length; i++) after.push(i);
    if (after.some((i) => this.events[i]![0] === "your move retracted")) return null;
    const done = after.find((i) => this.events[i]![0] === "done") ?? null;
    if (done !== null && this.events.slice(done + 1).some(([k]) => k === "answer retracted")) return null; // the decision was opened again
    return done;
  }

  /** Keep only the answer events since the last retraction, and every other event with its time (deskfile.apply_answer_retraction). */
  applyAnswerRetraction(): void {
    let last = -1;
    this.events.forEach(([k], i) => {
      if (k === "answer retracted") last = i;
    });
    if (last < 0) return;
    const keep = this.events.flatMap(([k], i) => (i >= last || !ANSWER_KEYS.includes(k) ? [i] : []));
    this.events = keep.map((i) => this.events[i]!);
    if (this.times.length) this.times = keep.map((i) => this.times[i]!);
  }

  /** Whether the last answer line is a retraction (deskfile.answer_retracted). */
  answerRetracted(): boolean {
    for (let i = this.events.length - 1; i >= 0; i--) {
      const k = this.events[i]![0];
      if (k === "answer retracted") return true;
      if (k === "answer" || k === "revised" || k === "answered by") break;
    }
    return false;
  }

  /** Items of a counted list left unanswered (deskfile.items_open). */
  itemsOpen(): boolean {
    return Boolean(this.items) && !this.answered();
  }

  /** The person's words on the move they ended, "" for none; null when no move was ended so (deskfile.done_by_person). */
  doneByPerson(): string | null {
    const i = this.moveDone();
    if (i === null || i >= this.times.length) return null;
    const v = this.events[i]![1];
    return this.personDone.has(`${this.times[i]}\u0000${v}`) ? v : null;
  }
  last(key: string): string | null {
    const vals = this.events.filter(([k]) => k === key).map(([, v]) => v);
    return vals.length ? vals[vals.length - 1]! : null;
  }

  private next(i: number): Event {
    return i + 1 < this.events.length ? this.events[i + 1]! : ["", ""];
  }

  answerer(owner = ""): string {
    const stand = new Map<number | null, [string, string, string | null]>();
    this.events.forEach(([k, v], i) => {
      if (k !== "answer" && k !== "revised") return;
      const nxt = this.next(i);
      const who = nxt[0] === "answered by" ? nxt[1] : "";
      const words = squash(wordsOf(v)).toLowerCase();
      for (const g of groupsOf(v)) {
        if (!stand.has(g)) stand.set(g, ["", "", null]);
        const s = stand.get(g)!;
        s[0] = who;
        s[1] = words;
        if (!who || (owner && who.trim().toLowerCase() === owner.trim().toLowerCase())) s[2] = words;
      }
    });
    const by = new Map<number | null, string>();
    for (const [g, [who, words, own]] of stand) by.set(g, own === words ? "" : who);
    if (by.has(null)) return by.get(null)!;
    const items = [...by.keys()].filter((g): g is number => g !== null).sort((a, b) => a - b);
    for (const g of items) if (by.get(g)) return by.get(g)!;
    return "";
  }

  answers(): [string, string][] {
    const out: [string, string][] = [];
    for (const [k, v] of this.events) {
      if (k === "answer") out.push([v, ""]);
      else if (k === "answered by" && out.length && !out[out.length - 1]![1]) out[out.length - 1] = [out[out.length - 1]![0], v];
    }
    return out;
  }

  raced(upto?: number): boolean {
    const groups = new Map<number | null, [Set<string>, number]>();
    this.events.slice(0, upto).forEach(([k, v], i) => {
      if (k !== "answer") return;
      for (const g of groupsOf(v)) {
        const [texts] = groups.get(g) ?? [new Set<string>(), 0];
        groups.set(g, [new Set([...texts, squash(wordsOf(v)).toLowerCase()]), i]);
      }
    });
    for (const [g, [texts, last]] of groups) {
      const [said] = this.latest(g, upto);
      const differ = said.size >= 3 ? new Set([...said.values()].map(([w]) => w)).size > 1 : texts.size > 1;
      if (differ && !this.contestEnded(g, last, upto)) return true;
    }
    return false;
  }

  latest(g: number | null, upto?: number): [Map<string, [string, string]>, number] {
    const said = new Map<string, [string, string]>();
    let at = -1;
    const ev = this.events.slice(0, upto);
    ev.forEach(([k, v], i) => {
      if ((k !== "answer" && k !== "revised") || deskRevision(ev, i) || !groupsOf(v).includes(g)) return;
      const nxt = this.next(i);
      const who = (nxt[0] === "answered by" ? nxt[1] : "").trim();
      const key = who.toLowerCase() === this.owner.trim().toLowerCase() ? "" : who.toLowerCase();
      said.set(key, [squash(wordsOf(v)).toLowerCase(), wordsOf(v).trim()]);
      at = i;
    });
    return [said, at];
  }

  contestEnded(g: number | null, last: number, upto?: number): boolean {
    const ev = this.events.slice(0, upto);
    const [said, at] = this.latest(g, upto);
    if (said.size >= 3) {
      if (majority(said) !== null || this.ownersWord(at)) return true;
      for (let j = at + 1; j < ev.length; j++) {
        const v = ev[j]![1];
        if (deskRevision(ev, j) && ev[j - 1]![0] === "reconciled" && (itemsOf(v).size === 0 || (g !== null && itemsOf(v).has(g)))) {
          return true;
        }
      }
      return false;
    }
    return ev
      .slice(last + 1)
      .some(([k, v]) => k === "revised" && (itemsOf(v).size === 0 || (g !== null && itemsOf(v).has(g))));
  }

  ownersWord(i: number): boolean {
    if (i < 0 || this.events[i]![0] !== "revised" || deskRevision(this.events, i)) return false;
    const nxt = this.next(i);
    return nxt[0] !== "answered by" || nxt[1].trim().toLowerCase() === this.owner.trim().toLowerCase();
  }

  conflict(): boolean {
    if (!this.contested()) return false;
    const answers = this.events.flatMap(([k], i) => (k === "answer" ? [i] : []));
    const from = (answers.length ? answers[answers.length - 1]! : -1) + 1;
    return this.events.slice(from).some(([k]) => k === "conflict");
  }

  contested(): boolean {
    return this.raced();
  }

  decidedAfterWithdrawal(): boolean {
    if ((this.last("closed") ?? "").split(",")[0]!.trim() !== "withdrawn") return false;
    const w = this.events.flatMap(([k], i) => (k === "withdrawn" ? [i] : []));
    return (
      w.length > 0 &&
      this.events.slice(w[w.length - 1]! + 1).some(([k]) => k === "answer" || k === "revised" || k === "answered by")
    );
  }

  late(): boolean {
    const closes = this.events.flatMap(([k], i) => (k === "closed" ? [i] : []));
    if (!closes.length || this.decidedAfterWithdrawal()) return false;
    const after = this.events.slice(closes[closes.length - 1]! + 1);
    const answers = after.flatMap(([k], i) => (k === "answer" ? [i] : []));
    return answers.length > 0 && !after.slice(answers[answers.length - 1]! + 1).some(([k]) => k === "revised");
  }

  lateOther(owner: string): number | null {
    const closes = this.events.flatMap(([k], i) => (k === "closed" ? [i] : []));
    if (!closes.length || this.withdrawn() || this.decidedAfterWithdrawal()) return null;
    const said: number[] = [];
    for (let i = closes[closes.length - 1]! + 1; i < this.events.length; i++) {
      if (this.events[i]![0] === "answer" || this.events[i]![0] === "revised") said.push(i);
    }
    if (!said.length) return null;
    const i = said[said.length - 1]!;
    const nxt = this.next(i);
    const who = nxt[0] === "answered by" ? nxt[1] : "";
    return who && who.trim().toLowerCase() !== owner.trim().toLowerCase() ? i : null;
  }
}

const READ_MARK = /^(?:consensus|superset) of [^:]+$/;

export function deskRevision(events: Event[], j: number): boolean {
  if (j < 1 || events[j]![0] !== "revised") return false;
  const [k, v] = events[j - 1]!;
  return k === "majority" || (k === "reconciled" && READ_MARK.test(v));
}

export function majority(said: Map<string, [string, string]>): string | null {
  if (said.size < 3) return null;
  const counts = new Map<string, number>();
  for (const [w] of said.values()) counts.set(w, (counts.get(w) ?? 0) + 1);
  let best = "";
  let n = 0;
  for (const [w, c] of counts) if (c > n) [best, n] = [w, c];
  return 2 * n > said.size ? best : null;
}

/** A majority's answer read in as the answer that stands (deskfile.settle_majorities). */
export function settleMajorities(q: Question): void {
  const out: Event[] = [];
  const times: number[] = [];
  const held = new Map<number | null, string | null>();
  const timed = q.times.length === q.events.length;
  const ev = q.events;
  const voice = (j: number) => (ev[j]![0] === "answer" || ev[j]![0] === "revised") && !deskRevision(ev, j);
  ev.forEach(([k], i) => {
    out.push(ev[i]!);
    if (timed) times.push(q.times[i]!);
    if (voice(i) && i + 1 < ev.length && ev[i + 1]![0] === "answered by") return;
    const j = voice(i) ? i : k === "answered by" && i && voice(i - 1) ? i - 1 : null;
    if (j === null) return;
    for (const g of groupsOf(ev[j]![1])) {
      const upto = new Question("", { events: ev.slice(0, i + 1), owner: q.owner });
      const [said] = upto.latest(g);
      let m = majority(said);
      if ((m && new Set([...said.values()].map(([w]) => w)).size === 1) || upto.ownersWord(j)) m = null;
      if (m && (m !== held.get(g) || squash(wordsOf(ev[j]![1])).toLowerCase() !== m)) {
        const who = [...said.entries()].filter(([, [x]]) => x === m).map(([w]) => w);
        const names = who.map((w) => w || q.owner || "the owner");
        const marks: Event[] = [
          ["majority", `${names.join(", ")} of ${said.size}`],
          ["revised", (g !== null ? `(item ${g}) ` : "") + said.get(who[who.length - 1]!)![1]],
        ];
        if (!who.includes("")) marks.push(["answered by", names.join(", ")]);
        out.push(...marks);
        if (timed) for (let x = 0; x < marks.length; x++) times.push(q.times[i]!);
      }
      held.set(g, m);
    }
  });
  q.events = out;
  if (timed) q.times = times;
}

export const BUCKETS = [
  "waiting",
  "unfinished",
  "with its asker",
  "your move",
  "settling",
  "notice",
  "contested",
  "conflict",
  "withdrawn",
] as const;
export const CATEGORIES = ["blocking", "free"] as const;

// "nothing else waits", "no other work waits": the field already named what waits, so it is no no-wait clause (kit #1617)
const NO_WAIT = /\b(?:no|nothing)\b(?![^;.,]*\b(?:else|other)\b)[^;.,]*\bwait(?:s|ing)?\b/;
const WAITS = /\bwait(?:s|ing)?\b/;

export function blocksNothing(blocks: string | undefined | null): boolean {
  const t = squash(blocks ?? "").toLowerCase();
  if (!t || t === "-" || NO_WAIT.test(t)) return true;
  if (WAITS.test(t)) return false;
  return t.startsWith("nothing") || t.startsWith("none") || t.startsWith("no ");
}

export function category(q: Question): "blocking" | "free" {
  return blocksNothing(q.fields["blocks"]) ? "free" : "blocking";
}

export function bucket(q: Question, owner: string): string {
  if (q.withdrawn()) return "withdrawn";
  if (q.contested()) return q.conflict() ? "conflict" : "contested";
  if (q.move() !== null) return "your move";
  if (q.moveDone() !== null && !q.itemsOpen()) return "settling";
  if (q.answered()) {
    const by = q.answerer(owner);
    return by && by.trim().toLowerCase() !== owner.toLowerCase() ? "notice" : "settling";
  }
  if (q.held) return "held";
  if (q.remarks.length) return "with its asker";
  return q.problem ? "unfinished" : "waiting";
}

export function due(q: Question, now: number): string {
  if (q.deadline === null) return "no deadline";
  const d = q.deadline - dayOf(now);
  if (d < 0) return `OVERDUE by ${ago(-d * DAY_MS)}`;
  return d === 0 ? "due today" : `due in ${ago(d * DAY_MS)}`;
}

export function readCount(q: Question, form: string): void {
  const m = FORM_ITEMS_RE.exec(form);
  if (m && Number(m[1]) > 0) q.items = Number(m[1]);
}

/** The fields every question needs, typed, or the first one missing or unreadable in `problem` (deskfile.finish). */
export function finish(q: Question): void {
  try {
    const m = /^S([1-4])\b/.exec(q.fields["severity"] ?? "");
    if (!m) throw new PyValueError(`severity ${repr(q.fields["severity"] ?? "missing")}`);
    q.severity = Number(m[1]);
    if (!("blocks" in q.fields)) throw new PyValueError("blocks missing");
    q.blocked = !blocksNothing(q.fields["blocks"]);
    const dl = q.fields["deadline"];
    if (dl === undefined) throw new PyValueError("deadline missing");
    q.deadline = readDeadline(dl);
    if (!("asked" in q.fields)) throw new PyValueError("asked missing");
    q.asked = parseWhen(q.fields["asked"]!);
  } catch (e) {
    if (!(e instanceof PyValueError)) throw e;
    q.problem = e.message;
  }
  // read whatever stopped a field before it: a reader of termDays meets the days (deskfile.finish, kit #2105)
  if ("term" in q.fields) {
    const tm = /^(\d+)\s*days?$/.exec(q.fields["term"]!);
    if (tm) q.termDays = Number(tm[1]);
    else if (!q.problem) q.problem = `term ${repr(q.fields["term"]!)}`;
  }
}

function ver(s: string): number[] {
  return /^\d+(\.\d+)*$/.test(s) ? s.split(".").map(Number) : [];
}
function verCmp(a: number[], b: number[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i]! - b[i]!;
  return a.length - b.length;
}

export function behind(desk: Desk): string {
  if (!desk.template) return `names no template version; the kit's is ${TEMPLATE}`;
  if (!ver(desk.template).length) {
    return `unknown: its template version ${repr(desk.template)} (person.toml [desk] template) is no version; the kit's is ${TEMPLATE}`;
  }
  if (verCmp(ver(desk.template), ver(TEMPLATE)) < 0) return `is template ${desk.template}; the kit's is ${TEMPLATE}`;
  return "";
}

/** '3 hours', 'a day', '10 days', '3 weeks' (deskfile.ago). */
export function ago(spanMs: number): string {
  const s = Math.abs(spanMs) / 1000;
  for (const [unit, size, floor] of [
    ["week", 604800, 1209600],
    ["day", 86400, 86400],
    ["hour", 3600, 3600],
    ["minute", 60, 60],
  ] as const) {
    if (s >= floor) {
      const n = Math.floor(s / size);
      return n === 1 ? (unit === "hour" ? "an hour" : `a ${unit}`) : `${n} ${unit}s`;
    }
  }
  return "moments";
}

export { days };

const DEADLINE_RE = /^(none|\d{4}-\d{2}-\d{2})\.?(?:\s*\(.*\))?$/i;

/** A Deadline field's value: a day number, or null for the word none; either may carry a reason in parentheses (deskfile.read_deadline). */
export function readDeadline(dl: string): number | null {
  const m = DEADLINE_RE.exec(dl.trim());
  try {
    if (m) return m[1]!.toLowerCase() === "none" ? null : dateFromIso(m[1]!);
  } catch (e) {
    if (!(e instanceof PyValueError)) throw e;
  }
  throw new PyValueError(
    `deadline ${repr(dl)}: it takes a date YYYY-MM-DD or the word none, either followed only by a reason in parentheses`,
  );
}

/** When silence ends for a question nobody answered (deskfile.term_at): asked plus its term, or the deadline's end. */
/** When silence ends: one term from release or initial visibility. A deadline raises urgency but cannot shorten a
 * visible term (kit v0.1.408). */
export function termAt(q: Question, timers: Timers): number {
  const term = q.termDays !== null ? q.termDays : timers.term_days;
  return q.visibleAt() + term * DAY_MS;
}

// --- the person's quiet hours (deskfile.QuietHours, answer_by) -----------------------------------------------------

/** The wall clock of instant T in ZONE: its fields, and the wall time read as if it were UTC (ms). */
export function wallClock(t: number, zone: string): { day: number; ms: number; wall: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(t));
  const get = (k: string) => Number(parts.find((p) => p.type === k)!.value);
  const sub = ((t % 1000) + 1000) % 1000;
  const wall = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second")) + sub;
  const day = Math.floor(wall / DAY_MS);
  return { day, ms: wall - day * DAY_MS, wall };
}

function offsetAt(t: number, zone: string): number {
  return wallClock(t, zone).wall - t;
}

/**
 * The instant of wall time WALL (ms, read as if UTC) in ZONE and its UTC offset, as zoneinfo resolves it with fold=0: in a gap or an
 * overlap, the offset in force before the transition.
 */
export function fromWall(wall: number, zone: string): [number, number] {
  const before = offsetAt(wall - DAY_MS, zone);
  const after = offsetAt(wall + DAY_MS, zone);
  if (before === after) return [wall - before, before];
  let lo = wall - DAY_MS;
  let hi = wall + DAY_MS;
  while (hi - lo > 1000) {
    const mid = Math.floor((lo + hi) / 2);
    if (offsetAt(mid, zone) === before) lo = mid;
    else hi = mid;
  }
  // zoneinfo's fold 0 places the transition at its UTC instant plus the larger of the two offsets, in wall time
  const off = wall >= hi + Math.max(before, after) ? after : before;
  return [wall - off, off];
}

export interface QuietHours {
  zone: string;
  /** ms after local midnight */
  start: number;
  end: number;
}

const CLOCK = /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/;

export function quietContains(h: QuietHours, clock: number): boolean {
  if (h.start < h.end) return h.start <= clock && clock < h.end;
  return clock >= h.start || clock < h.end;
}

/** The local date (a day number) the person last came out of quiet hours. */
export function wakingDay(h: QuietHours, at: number): number {
  const { day, ms } = wallClock(at, h.zone);
  return ms < h.end ? day - 1 : day;
}

/** The person's quiet hours from person.toml's [person], or null and why (QuietHours.from_card). */
export function quietFromCard(person: Record<string, Value>): [QuietHours | null, string] {
  const tz = person["timezone"];
  try {
    if (typeof tz !== "string" || !tz) throw new Error();
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
  } catch {
    return [null, "The card's timezone is missing or unreadable."];
  }
  const bounds: number[] = [];
  for (const key of ["quiet_start", "quiet_end"]) {
    const value = person[key];
    if (value === undefined) return [null, `The card is missing ${key}.`];
    if (typeof value !== "string" || !CLOCK.test(value)) return [null, `The card's ${key} must be a time in HH:MM format.`];
    bounds.push((Number(value.slice(0, 2)) * 60 + Number(value.slice(3))) * 60_000);
  }
  if (bounds[0] === bounds[1]) return [null, "The card's quiet_start and quiet_end are identical."];
  return [{ zone: tz as string, start: bounds[0]!, end: bounds[1]! }, ""];
}

/** When the person should answer by (an instant), and whether the default falls in quiet hours (deskfile.answer_by). */
export function answerBy(at: number, h: QuietHours | null): [number | null, boolean | null] {
  if (h === null) return [null, null];
  const local = wallClock(at, h.zone);
  if (!quietContains(h, local.ms)) return [at, false];
  let day = local.day;
  if (local.ms < h.start) day -= 1;
  let [start, offset] = fromWall(day * DAY_MS + h.start, h.zone);
  if (offset !== local.wall - at) {
    // a clock change skipped the start or crossed a boundary twice: walk real minutes back into the window
    const minute = 60_000;
    let t = Math.floor(at / minute) * minute;
    while (quietContains(h, wallClock(t - minute, h.zone).ms)) t -= minute;
    start = t;
  }
  return [start, true];
}
