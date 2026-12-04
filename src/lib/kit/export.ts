/**
 * The desk's one JSON document (classes/desk/export.py, schema 1), computed from what a desk source serves: its
 * issues and reactions, its committed files, the history of its order.toml, and its inbox where one can be read.
 * The same document the kit prints, key for key, but for two keys only the machine running the kit can know, which
 * a source says as unknown (`mover`, the kit's record of its mover's last run; `read`, the age of its kept copy).
 *
 * Ported from agent-seat-blueprints (MIT License, Copyright (c) 2026 winternewt); see docs/KIT_PORT.md.
 */

import {
  ago,
  behind,
  bucket,
  CATEGORIES,
  category,
  due,
  FIELD_RE,
  follows,
  inboxHolds,
  loadDesk,
  loadOrder,
  localToday,
  NotADesk,
  overlays,
  parseWhen,
  pyStr,
  pyValue,
  revisitDay,
  revisitDue,
  TEMPLATE,
  type Desk,
  type InboxEntry,
  type Order,
  type Question,
} from "./deskfile";
import { epicKind, epicOf, ForgeError, toQuestion, withParents, type IssueNode, type ReactionNode } from "./forge";
import { FORMULAS, level, orderQuestions, score, type Score } from "./priority";
import { DAY_MS, iso, isoDate, PyValueError, repr, rstrip, sortedBy, splitlines, squash, strftime } from "./py";
import { readConfig } from "./toml";
import { asVerdict, choose, HEADER, isMatch, OPTIONAL, parseShowing, readRows, rowCategory, SHOWING, type Row } from "./trial";

export const SCHEMA = 1;

/** What the export reads. Every method may throw ForgeError (the forge unreadable): the export is then unknown. */
export interface DeskSource {
  /** Where the desk is, for the kit's messages (its folder there; owner/name here). */
  where: string;
  /** A committed file of the desk by its path, or null when there is none. */
  file(path: string): Promise<string | null>;
  /** The desk's issues in STATE, as the kit's page query reads them; the issues repository is person.toml's. */
  issues(repo: string, state: "OPEN" | "CLOSED"): Promise<IssueNode[]>;
  /** Each issue's thumbs-up in STATE, by number. */
  reactions(repo: string, state: "OPEN" | "CLOSED"): Promise<Map<number, ReactionNode[]>>;
  /**
   * Each commit of order.toml, oldest first: its sha, its time as the kit prints it (git's %cI) and the file's text
   * then (null in the commit that removed it); or a string saying why that history cannot be read.
   */
  orderHistory(): Promise<{ sha: string; at: string; text: string | null }[] | string>;
  /** The files of inbox/, by name, each its text or null when it cannot be read as UTF-8; a string when unknown. */
  inbox(): Promise<{ name: string; text: string | null }[] | string>;
  /** The kit's record of its mover's last run (deskfile.mover_lag), or why it is unknown. */
  mover(desk: Desk): Promise<string>;
  /** How old what was read may be (forge.read_age). */
  readAge(): { checked: string | null; whole: Record<string, string | null> };
}

export type ExportDoc = Record<string, unknown>;
export interface ExportResult {
  /** The document, or {unknown: why} when the export could not run (the kit's exit 3). */
  doc: ExportDoc;
  /** The kit's exit status: 0 every question well-formed and ranked, 1 one unfinished, misfiled or unranked, 3 unknown. */
  status: 0 | 1 | 3;
  /** What the kit would say on stderr. */
  warnings: string[];
}

const KINDS = ["answer", "context", "star", "order", "note"];
const OPTION_RE = /^\s*(?:\*\*)?(\d+)[.)](?:\*\*)?\s+(.*\S)\s*$/;
// Python's (?ims) with \Z: a line start, any character, the text's very end
const DEFAULT_RE = () => /^[ \t]*(?:\*\*)?If nobody answers\b[\s\S]*?(?=\n[ \t]*\n|(?![\s\S]))/gim;
const RELAYED_NOTE = "<!-- relayed:note -->";
const OPTIONS_HEAD = /^\s*(?:\*\*|#+\s*)?Options?\b/i;
const FORM_MARK = /<!--\s*form:\s*(items|one)(?:\s+\d+)?\s*-->/i;
const PER_ITEM = /\b(?:for each item|per item|each item is a yes|answer (?:each|every) item|item by item)\b/i;
const HIDDEN = /<!--[\s\S]*?-->/g;
const EPICS_CLOSED_DAYS = 14;

const num = (q: Question) => Number(q.handle.replace(/^#+/, ""));

function stripDefault(body: string): string {
  return body.replace(DEFAULT_RE(), "");
}

export interface Option {
  n: number;
  text: string;
}

function numberedRuns(body: string): [boolean, Option[]][] {
  body = stripDefault(body);
  const runs: [boolean, Option[]][] = [];
  let run: Option[] = [];
  let headed = false;
  let lastText = "";
  for (const line of splitlines(body)) {
    const m = OPTION_RE.exec(line);
    if (m && Number(m[1]) === run.length + 1) {
      if (!run.length) headed = OPTIONS_HEAD.test(lastText);
      run.push({ n: Number(m[1]), text: m[2]!.trim() });
      continue;
    }
    if (run.length && line.trim() && (line[0] === " " || line[0] === "\t") && !m) {
      run[run.length - 1]!.text += " " + line.trim();
      continue;
    }
    if (run.length && !line.trim()) continue;
    if (run.length >= 2) runs.push([headed, run]);
    run = m && Number(m[1]) === 1 ? [{ n: 1, text: m[2]!.trim() }] : [];
    if (run.length) headed = OPTIONS_HEAD.test(lastText);
    if (line.trim()) lastText = line;
  }
  if (run.length >= 2) runs.push([headed, run]);
  return runs;
}

export function options(body: string): Option[] {
  const runs = numberedRuns(body);
  const headed = runs.filter(([h]) => h).map(([, r]) => r);
  return headed.length ? headed[0]! : runs.length ? runs[runs.length - 1]![1] : [];
}

export function answerForm(body: string): string {
  const m = FORM_MARK.exec(body);
  if (m) return m[1]!.toLowerCase();
  return PER_ITEM.test(body) ? "items" : "one";
}

export function defaultOf(body: string): string {
  const m = DEFAULT_RE().exec(body);
  return m ? squash(m[0]) : "";
}

function conflictOf(q: Question): Record<string, unknown> | null {
  if (q.conflictPost === null) return null;
  const [t, body] = q.conflictPost;
  const sender = /<!-- from:([a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*) -->\s*(?:<!-- post:[0-9a-f]+ -->\s*)?$/i.exec(body);
  const text = body.replace(HIDDEN, "").trim().replace(/^\s*\*\*Conflict:\*\*\s*/, "");
  const opts = options(text);
  const lines = splitlines(text);
  let cut: number | null = null;
  if (opts.length) {
    const first = lines.findIndex((ln) => {
      const m = OPTION_RE.exec(ln);
      return m !== null && m[1] === "1" && m[2]!.trim().startsWith(opts[0]!.text.slice(0, 20));
    });
    if (first !== -1) {
      cut = first;
      while (cut > 0 && (!lines[cut - 1]!.trim() || OPTIONS_HEAD.test(lines[cut - 1]!))) cut -= 1;
    }
  }
  const latest = new Map<string, [number, string, string]>();
  for (const [at, by, words] of q.voices) latest.set(by.toLowerCase(), [at, by, words]);
  return {
    at: iso(t),
    from: sender ? sender[1] : "",
    analysis: (cut !== null ? lines.slice(0, cut) : lines).join("\n").trim(),
    options: opts,
    answers: sortedBy([...latest.values()], (v) => [v[0]]).map(([at, by, words]) => ({
      by,
      text: words.replace(HIDDEN, "").trim(),
      at: iso(at),
    })),
  };
}

/** Each file of inbox/ as it reads (export.read_inbox). */
export function readInbox(files: { name: string; text: string | null }[]): InboxEntry[] {
  const out: InboxEntry[] = [];
  const sorted = sortedBy(
    files.filter((f) => !f.name.startsWith(".")),
    (f) => [f.name],
  );
  for (const p of sorted) {
    const rec: InboxEntry = {
      file: `inbox/${p.name}`,
      kind: "",
      issue: null,
      from: null,
      showing: "",
      star: "",
      written: "",
      stuck: "",
      problem: "",
    };
    if (p.text === null) {
      rec.problem = "cannot be read: 'utf-8' codec can't decode the file";
      out.push(rec);
      continue;
    }
    const text = p.text;
    const fields: Record<string, string> = {};
    for (const line of splitlines(text)) {
      if (!line.trim()) break;
      for (const f of line.matchAll(FIELD_RE())) fields[f[1]!.trim().toLowerCase()] = f[2]!.trim();
    }
    const stuck = [...text.matchAll(/^\*\*Stuck:\*\*\s*(.*\S)\s*$/gm)].map((m) => m[1]!);
    if (stuck.length) fields["stuck"] = stuck[stuck.length - 1]!;
    const after = text.includes("\n\n") ? text.slice(text.indexOf("\n\n") + 2) : null;
    const words = (after ?? "").replace(/^\*\*Stuck:\*\*.*$/gm, "").trim();
    rec.kind = (fields["kind"] ?? "").toLowerCase();
    rec.from = rstrip(fields["from"] ?? "", ".").trim() || null;
    rec.showing = fields["showing"] ?? "";
    rec.star = rstrip(fields["star"] ?? "", ".");
    rec.written = rstrip(fields["written"] ?? "", ".");
    rec.stuck = fields["stuck"] ?? "";
    const m = /^#?(\d+)\.?$/.exec((fields["issue"] ?? "").trim());
    rec.issue = m ? Number(m[1]) : null;
    if (!KINDS.includes(rec.kind)) {
      rec.problem = `**Kind:** is ${repr(fields["kind"] ?? "missing")}, not one of ${KINDS.join(", ")}`;
    } else if ((rec.kind === "answer" || rec.kind === "context") && rec.issue === null) {
      rec.problem = "**Issue:** missing or not #N";
    } else if (rec.kind === "star" && !(rec.showing && rec.star)) {
      rec.problem = "a star needs **Showing:** and **Star:**";
    } else if (rec.kind === "order" && after === null) {
      rec.problem = "an order needs the person's words after the header";
    } else if (rec.kind === "note" && !words) {
      rec.problem = "a note needs the person's words after the header";
    }
    out.push(rec);
  }
  return out;
}

function showingText(row: Row): string {
  return SHOWING.filter((k) => row[k] || !OPTIONAL.includes(k))
    .map((k) => `${k}=${row[k]}`)
    .join(" ");
}

function withStars(rows: Row[], inbox: InboxEntry[]): Row[] {
  const seen = rows.map((r) => ({ ...r }));
  for (const i of inbox) {
    if (i.kind !== "star" || i.problem) continue;
    let star: Row;
    try {
      star = parseShowing(i.showing);
    } catch (e) {
      if (e instanceof PyValueError) continue;
      throw e;
    }
    const verdict = isMatch(star) ? asVerdict(star, i.star) : null;
    if (verdict === null) continue;
    const row = seen.find((r) => r["id"] === star["id"]);
    if (row === undefined) seen.push({ ...star, verdict });
    else if (!row["verdict"]) row["verdict"] = verdict;
  }
  return seen;
}

/** `d > c = b > a` and `a < b = c < d` as one string; null for an empty or mixed chain (export.one_spelling). */
function oneSpelling(chain: string): string | null {
  let tokens = chain
    .trim()
    .split(/\s*([<>=])\s*/)
    .filter((t) => t);
  const ops = tokens.filter((_, i) => i % 2 === 1);
  if (!tokens.length || tokens.length % 2 === 0 || (ops.includes("<") && ops.includes(">"))) return null;
  if (ops.includes(">")) tokens = [...tokens].reverse().map((t) => (t === ">" ? "<" : t));
  return tokens.join(" ");
}

async function orders(src: DeskSource): Promise<[unknown[] | null, string]> {
  const history = await src.orderHistory();
  if (typeof history === "string") return [null, history];
  const out: unknown[] = [];
  const seen = new Set<string>();
  for (const { sha, at, text } of history) {
    if (text === null) continue;
    let chain: string;
    try {
      chain = pyStr(readConfig(text)["order"]?.["chain"] ?? "").trim();
    } catch (e) {
      return [null, `order.toml at ${sha.slice(0, 12)} cannot be parsed: ${(e as Error).message}`];
    }
    const key = oneSpelling(chain);
    if (key && !seen.has(key)) {
      seen.add(key);
      out.push({ at, chain, sha });
    }
  }
  return [out, ""];
}

function epicList(openEpics: IssueNode[], closedEpics: IssueNode[], questions: Question[], now: number): unknown[] {
  const under = new Map<number, Question[]>();
  for (const q of questions) {
    const n = epicOf((q.raw ?? {}) as unknown as IssueNode);
    if (n !== null) under.set(n, [...(under.get(n) ?? []), q]);
  }
  const since = now - EPICS_CLOSED_DAYS * DAY_MS;
  const out = [...openEpics, ...closedEpics.filter((e) => e.closedAt && parseWhen(e.closedAt) >= since)].map((e) => {
    const n = Number(e.number);
    const kids = sortedBy(under.get(n) ?? [], (q) => [num(q)]);
    const total = e.subIssuesSummary?.total ?? null;
    const labels = (e.labels?.nodes ?? []).map((l) => l.name);
    const why =
      total !== null && kids.length >= total
        ? ""
        : total === null
          ? "the forge did not say how many questions it has"
          : `${kids.length} of its ${total} questions were found among the desk's issues`;
    return {
      number: n,
      url: e.url || "",
      kind: epicKind(e),
      title: e.title ?? "",
      body: e.body || "",
      repo: labels.find((x) => x.startsWith("repo:"))?.slice(5) ?? "",
      seat: labels.find((x) => x.startsWith("seat:"))?.slice(5) ?? "",
      created: e.createdAt ?? null,
      state: e.closedAt ? "closed" : "open",
      closed_at: e.closedAt ?? null,
      children: kids.map(num),
      open: kids.filter((q) => !q.closed).length,
      closed: kids.filter((q) => q.closed).length,
      total,
      children_why: why,
    };
  });
  return sortedBy(out, (x) => [x.created ?? "", x.number]);
}

function stamps(closed: Question[], owner: string, reacts: Map<number, ReactionNode[]>): unknown[] {
  const out: { number: number; at: string }[] = [];
  for (const q of closed) {
    const mine = (reacts.get(num(q)) ?? [])
      .filter((r) => r.content === "THUMBS_UP" && (r.user?.login ?? "").toLowerCase() === owner.toLowerCase())
      .map((r) => r.createdAt)
      .sort();
    if (mine.length) out.push({ number: num(q), at: mine[0]! });
  }
  return sortedBy(out, (r) => [r.at, r.number]);
}

function relayed(questions: Question[]): unknown[] {
  const out: { number: number; at: string; kind: string }[] = [];
  for (const q of questions) {
    for (const [t, , , text, readsAs] of q.comments) {
      const kind =
        readsAs === "asked back"
          ? "asked back"
          : readsAs === "note" && text.trimStart().startsWith("Context from ")
            ? "context"
            : readsAs === "note" && text.includes(RELAYED_NOTE)
              ? "note"
              : "";
      if (kind) out.push({ number: num(q), at: iso(t)!, kind });
    }
  }
  return sortedBy(out, (r) => [r.at, r.number]);
}

const unknown = (why: string, warnings: string[]): ExportResult => ({ doc: { unknown: why }, status: 3, warnings });

/** The export at NOW (milliseconds), from SRC (export.main). */
export async function buildExport(src: DeskSource, now: number): Promise<ExportResult> {
  const warnings: string[] = [];
  const warn = (s: string) => warnings.push(`export.py: ${s}`);
  let desk: Desk;
  try {
    desk = loadDesk(await src.file("person.toml"), src.where, warn);
  } catch (e) {
    if (e instanceof NotADesk) return unknown(e.message, warnings);
    if (e instanceof ForgeError) return unknown(e.message, warnings);
    throw e;
  }
  if (desk.contract !== 2) return unknown("export reads a desk kept on issues (data contract 2); this one is on files", warnings);

  let formula: string;
  let qs: Question[];
  let recent: Question[];
  let lost: string[];
  let closed: Question[];
  let reacts: Map<number, ReactionNode[]>;
  let order: Order;
  let orderText: string | null;
  let reposText: string | null;
  const openEpics: IssueNode[] = [];
  const closedEpics: IssueNode[] = [];
  try {
    formula = pyStr(desk.person["priority"]?.["formula"] ?? "sets");
    if (!(FORMULAS as readonly string[]).includes(formula)) {
      return unknown(`person.toml [priority] formula ${repr(formula)} is not one of ${FORMULAS.join(", ")}`, warnings);
    }
    const [closedRaw, openRaw] = await Promise.all([src.issues(desk.issues, "CLOSED"), src.issues(desk.issues, "OPEN")]);
    const filled = withParents(openRaw, closedRaw);
    const closedIssues: IssueNode[] = [];
    for (const i of filled.closed) (epicKind(i) ? closedEpics : closedIssues).push(i);
    const openIssues: IssueNode[] = [];
    for (const i of filled.open) (epicKind(i) ? openEpics : openIssues).push(i);
    const since = now - 14 * DAY_MS;
    const openQs = openIssues.map((i) => toQuestion(i, desk.owner));
    recent = closedIssues
      .filter((i) => !i.updatedAt || parseWhen(i.updatedAt) >= since)
      .map((i) => toQuestion(i, desk.owner));
    lost = openQs.filter((q) => !(q.repo && q.seat)).map((q) => q.handle);
    qs = openQs.filter((q) => q.repo && q.seat);
    closed = closedIssues.map((i) => toQuestion(i, desk.owner));
    reacts = await src.reactions(desk.issues, "CLOSED");
    [orderText, reposText] = await Promise.all([src.file("order.toml"), src.file("repos.toml")]);
    order = loadOrder(orderText, reposText);
  } catch (e) {
    if (e instanceof ForgeError || e instanceof PyValueError) return unknown(e.message, warnings);
    throw e;
  }

  const byBucket = new Map<string, Question[]>();
  for (const q of qs) {
    const b = bucket(q, desk.owner);
    byBucket.set(b, [...(byBucket.get(b) ?? []), q]);
  }
  const queued = [...(byBucket.get("waiting") ?? []), ...(byBucket.get("unfinished") ?? [])];
  const scored = orderQuestions(
    queued.map((q) => [score(q, now), q]),
    order,
    now,
    formula,
  );
  const position = new Map(scored.map(([, q], i) => [q, i + 1]));

  const setOf = (s: Score, q: Question): string | null => {
    if (q.severity === 1) return "S1, any project";
    if (formula === "hybrid" && s[1] === 1) return "urgent: a seat is blocked, or due within 2 days";
    if ((formula !== "sets" && formula !== "hybrid") || !order.rank.size) return null;
    return level(q, order) === null ? `${q.repo}, not in your project order` : q.repo;
  };

  const unranked =
    Boolean(order.problem) ||
    (!order.chain && scored.length > 0) ||
    scored.some(([s, q]) => s !== null && order.rank.size > 0 && q.severity !== 1 && level(q, order) === null);
  const inboxFiles = await src.inbox();
  const inbox = typeof inboxFiles === "string" ? [] : readInbox(inboxFiles);
  const veto = desk.timers.veto_hours * 3_600_000;

  const one = (q: Question, b: string): Record<string, unknown> => {
    const n = num(q);
    const s = b === "waiting" || b === "unfinished" ? score(q, now) : null;
    const raw = (q.raw ?? {}) as unknown as IssueNode;
    const labels = (raw.labels?.nodes ?? []).map((l) => l.name);
    const body = raw.body || "";
    const term = q.termDays || desk.timers.term_days;
    return {
      number: n,
      url: raw.url || `https://github.com/${desk.issues}/issues/${n}`,
      title: q.title,
      body,
      options: options(body),
      answer_form: answerForm(body),
      default: defaultOf(body),
      fields: Object.fromEntries(
        ["from", "blocks", "deadline", "term", "asked", "severity", "tag"].map((k) => [k, q.fields[k] ?? ""]),
      ),
      repo: q.repo,
      seat: q.seat,
      labels,
      bucket: b,
      category: category(q),
      problem: q.problem,
      priority: s === null ? null : { p: s[0], urgency: s[1], set: setOf(s, q), position: position.get(q) ?? null },
      asked: { at: iso(q.asked), ago: q.asked !== null ? ago(now - q.asked) : null },
      due: due(q, now),
      deadline: isoDate(q.deadline),
      blocked: q.blocked,
      term_ends: q.asked !== null ? iso(q.asked + term * DAY_MS) : null,
      answers: q.answers().map(([t, by]) => ({ text: t, by: by || desk.owner })),
      remarks: q.remarks.map(([t, text]) => ({ at: iso(t), text })),
      notice:
        b === "notice" ? { by: q.answerer(desk.owner), accepted_at: q.changed !== null ? iso(q.changed + veto) : null } : null,
      changed: iso(q.changed),
      move: q.move(),
      comments: q.comments.map(([t, e, a, text, r, f]) => ({
        created: iso(t),
        edited: iso(e),
        author: a,
        body: text,
        reads_as: r,
        from: f,
      })),
      with_secretary: inbox
        .filter((i) => inboxHolds(i).has(n) || (i.issue === n && !i.problem))
        .map((i) => ({ file: i.file, kind: i.kind, from: i.from, written: i.written, stuck: i.stuck })),
      epic: epicOf(raw),
      conflict: b === "conflict" ? conflictOf(q) : null,
    };
  };

  const questions = scored.map(([, q]) => one(q, bucket(q, desk.owner)));
  for (const b of ["contested", "conflict", "notice", "with its asker", "your move", "settling", "withdrawn"]) {
    for (const q of byBucket.get(b) ?? []) questions.push(one(q, b));
  }

  // the trial's pairs, one per category (D198)
  const trials: Record<string, unknown>[] = [];
  const whys: Record<string, string> = {};
  let why = "";
  let rows: Row[] = [];
  try {
    rows = readRows(await src.file("trial.tsv"));
  } catch (e) {
    if (!(e instanceof PyValueError || e instanceof ForgeError)) throw e;
    why = `unknown: trial.tsv cannot be read: ${e.message}`;
  }
  const seen = why ? [] : withStars(rows, inbox);
  const cats = new Map(qs.map((q) => [q.rel, category(q)]));
  const latest = [...seen].reverse().find((r) => isMatch(r));
  const latestCat = latest ? rowCategory(latest, cats) : "";
  const day = strftime(now, "%Y%m%d");
  for (const cat of sortedBy([...CATEGORIES], (c) => [c !== latestCat ? 1 : 0])) {
    if (why) {
      whys[cat] = why;
      continue;
    }
    let [chosen, w] = await choose(
      desk,
      orderText,
      reposText,
      seen,
      qs,
      now,
      (a, b, aq, bq) => `${day}-w-${a}-${b}-${aq.replace(/^#+/, "")}-${bq.replace(/^#+/, "")}`,
      cat,
    );
    whys[cat] = w;
    if (chosen !== null && !chosen.pending && seen.some((r) => r["id"] === chosen!.row["id"])) {
      whys[cat] = `today's pair ${chosen.row["id"]} is recorded; the next comes tomorrow, or at a sitting`;
      chosen = null;
    }
    if (chosen !== null) {
      const row = Object.fromEntries(HEADER.map((h) => [h, chosen!.row[h] ?? ""]));
      trials.push({
        id: row["id"],
        category: cat,
        pending: chosen.pending,
        shown_at: row["shown_at"],
        place: Number.parseInt(row["place"]!, 10),
        first: row["first"],
        a: { formula: row["a"], number: Number(row["a_question"]!.replace(/^#+/, "")) },
        b: { formula: row["b"], number: Number(row["b_question"]!.replace(/^#+/, "")) },
        stays: chosen.stays ? Number(chosen.stays.replace(/^#+/, "")) : null,
        showing: showingText(row),
      });
    }
  }
  const trial = trials[0] ?? null;
  const trialWhy = trial ? "" : [...new Set(Object.values(whys))].join(" ");

  const epics = epicList(openEpics, closedEpics, [...qs, ...closed], now);

  let did: string | null = null;
  try {
    const text = await src.file(".blueprints.toml");
    if (text === null) throw new PyValueError("[Errno 2] No such file or directory");
    const id = readConfig(text)["repo"]?.["id"];
    if (id === undefined) throw new PyValueError(readConfig(text)["repo"] ? "'id'" : "'repo'");
    did = pyStr(id);
  } catch (e) {
    if (!(e instanceof PyValueError || e instanceof ForgeError)) throw e;
    warn(`the desk's id is unknown (.blueprints.toml: ${e.message})`);
  }
  const today = localToday(desk.person, now, warn);
  const [history, historyWhy] = await orders(src);
  let repos: unknown[] | null = null;
  let reposWhy = "";
  try {
    const rconf = reposText === null ? {} : readConfig(reposText);
    const flags = overlays(rconf);
    const desks = follows(rconf);
    repos = sortedBy([...flags.keys()], (k) => [k]).map((rid) => ({ id: rid, overlay: flags.get(rid), desk: desks.has(rid) }));
  } catch (e) {
    if (!(e instanceof PyValueError)) throw e;
    reposWhy = `unknown: repos.toml cannot be read: ${e.message}`;
  }

  const counts = Object.fromEntries(
    ["waiting", "unfinished", "with its asker", "your move", "settling", "notice", "contested", "conflict", "withdrawn"].map(
      (b) => [b, (byBucket.get(b) ?? []).length],
    ),
  );
  const doc: ExportDoc = {
    schema: SCHEMA,
    generated: iso(now),
    desk: {
      owner: desk.owner,
      issues: desk.issues,
      id: did,
      tz: pyStr(desk.person["person"]?.["timezone"] ?? ""),
      contract: desk.contract,
      template: desk.template,
      kit_template: TEMPLATE,
      behind: behind(desk),
      mover: await src.mover(desk),
      formula,
      order: {
        chain: order.chain,
        revisited: isoDate(order.revisited),
        problem: order.problem,
        revisit_due: revisitDue(order.revisited, today, revisitDay(desk.person, warn)),
      },
      timers: { ...desk.timers },
      read: src.readAge(),
    },
    questions,
    late: recent
      .filter((q) => q.late())
      .map((q) => {
        const last = q.answers()[q.answers().length - 1]!;
        return {
          number: num(q),
          title: q.title,
          answer: last[0],
          by: last[1] || desk.owner,
          closed: q.last("closed"),
          accepted_at: q.changed !== null && q.lateOther(desk.owner) !== null ? iso(q.changed + veto) : null,
        };
      }),
    misfiled: [...lost],
    epics,
    trial,
    trial_why: trialWhy,
    trials,
    trials_why: Object.fromEntries(CATEGORIES.map((c) => [c, whys[c] ?? ""])),
    inbox,
    inbox_unread: inbox.filter((i) => i.problem),
    counts,
    stamps: stamps(closed, desk.owner, reacts),
    context: relayed([...qs, ...closed]),
    orders: history,
    orders_why: historyWhy,
    repos,
    repos_why: reposWhy,
  };
  if (typeof inboxFiles === "string") doc["inbox_why"] = inboxFiles;
  const status = lost.length || unranked || (byBucket.get("unfinished") ?? []).length ? 1 : 0;
  return { doc, status, warnings };
}

export { pyValue };
