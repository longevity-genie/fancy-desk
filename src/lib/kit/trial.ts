/**
 * The A/B trial of the orderings (classes/desk/trial.py), as far as the export reads it: trial.tsv's rows, the
 * knockout's state, and the pair to show now (`choose`), proposed and never written.
 *
 * Ported from agent-seat-blueprints (MIT License, Copyright (c) 2026 winternewt); see docs/KIT_PORT.md.
 */

import { bucket, CATEGORIES, category, loadOrder, type Desk, type Question } from "./deskfile";
import { FORMULAS, orderQuestions, score } from "./priority";
import { PyValueError, repr, seededChoice, splitlines, strftime } from "./py";

export const HEADER = [
  "id",
  "shown_at",
  "a",
  "b",
  "place",
  "first",
  "a_question",
  "b_question",
  "verdict",
  "remark",
  "prefers",
  "category",
];
const OLD_HEADERS = [HEADER.slice(0, -2), HEADER.slice(0, -1)];
export const SHOWING = HEADER.filter((h) => h !== "verdict" && h !== "remark");
export const OPTIONAL = ["prefers", "category"];
const NAMES: Record<string, string> = { blocking: "blocking", free: "not blocking", "": "category unknown" };
const ROUND_ONE: [string, string, string | null][] = [
  ["sets", "hybrid", "sets"],
  ["points", "relative", null],
];
const [MATCH, TO_WIN] = [20, 15];

export type Row = Record<string, string>;

const isFormula = (f: string) => (FORMULAS as readonly string[]).includes(f);

/** trial.tsv's rows; null text is a file that is not there. PyValueError for one that does not read (trial.read_rows). */
export function readRows(text: string | null, path = "trial.tsv"): Row[] {
  if (text === null) return [];
  const lines = splitlines(text);
  const head = lines.length ? lines[0]!.split("\t") : [];
  const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
  if (!same(head, HEADER) && !OLD_HEADERS.some((h) => same(head, h))) {
    throw new PyValueError(`${path} does not start with the trial header`);
  }
  return lines.slice(1).map((line, i) => {
    const cells = line.split("\t");
    if (cells.length !== head.length) {
      throw new PyValueError(`${path} line ${i + 2} has ${cells.length} cells, not ${head.length}`);
    }
    const row: Row = Object.fromEntries(HEADER.map((h) => [h, ""]));
    head.forEach((h, j) => (row[h] = cells[j]!));
    return row;
  });
}

export function isMatch(r: Row): boolean {
  return isFormula(r["a"]!) && isFormula(r["b"]!);
}

function prefersOf(r: Row): Record<string, string> {
  if (r["prefers"]) {
    return Object.fromEntries(
      r["prefers"].split(",").map((p) => {
        const i = p.indexOf(":");
        if (i === -1) throw new PyValueError("dictionary update sequence element has length 1; 2 is required");
        return [p.slice(0, i), p.slice(i + 1)];
      }),
    );
  }
  return isMatch(r) ? { [r["a"]!]: r["a_question"]!, [r["b"]!]: r["b_question"]! } : {};
}

export function rowCategory(r: Row, cats: Map<string, string>): string {
  if (r["category"]) return r["category"];
  const seen = new Set([r["a_question"]!, r["b_question"]!].filter((q) => cats.has(q)).map((q) => cats.get(q)!));
  return seen.size === 1 ? [...seen][0]! : "";
}

function winner(r: Row): string | null {
  const v = r["verdict"]!;
  if (v && (v === r["a_question"] || v === r["b_question"])) return v;
  if (isMatch(r) && (v === r["a"] || v === r["b"])) return v === r["a"] ? r["a_question"]! : r["b_question"]!;
  return null;
}

function decisive(rows: Row[], a: string, b: string): Record<string, number> {
  const won: Record<string, number> = { [a]: 0, [b]: 0 };
  for (const r of rows) {
    const pair = new Set([r["a"], r["b"]]);
    if (pair.size !== new Set([a, b]).size || !pair.has(a) || !pair.has(b) || won[a]! + won[b]! >= MATCH) continue;
    const w = winner(r);
    const p = prefersOf(r);
    if (w !== null && p[a] && p[b] && p[a] !== p[b]) won[p[a] === w ? a : b]! += 1;
  }
  return won;
}

function result(rows: Row[], a: string, b: string, defender: string | null): [boolean, string | null] {
  const won = decisive(rows, a, b);
  if (won[a]! + won[b]! < MATCH) return [false, null];
  for (const side of [a, b]) if (won[side]! >= TO_WIN) return [true, side];
  return [true, defender];
}

function bracket(rows: Row[]): [[string, string][], string | null] {
  const winners: [boolean, string | null][] = [];
  const open: [string, string][] = [];
  for (const [a, b, defender] of ROUND_ONE) {
    const [done, w] = result(rows, a, b, defender);
    winners.push([done, w]);
    if (!done) open.push([a, b]);
  }
  if (open.length) return [open, null];
  const w1 = winners[0]![1];
  const w2 = winners[1]![1];
  if (w2 === null) return [[], w1];
  const [done, w] = result(rows, w1!, w2, w1);
  return [done ? [] : [[w1!, w2]], done ? w : null];
}

function views(orders: Record<string, string[]>, x: string, y: string): string {
  return FORMULAS.map((f) => `${f}:${orders[f]!.indexOf(x) < orders[f]!.indexOf(y) ? x : y}`).join(",");
}

function ordersNow(desk: Desk, orderText: string | null, reposText: string | null, qs: Question[], now: number) {
  const order = loadOrder(orderText, reposText);
  const waiting = qs.filter((q) => bucket(q, desk.owner) === "waiting");
  const scored = waiting.map((q) => [score(q, now), q] as [ReturnType<typeof score>, Question]);
  const orders = Object.fromEntries(FORMULAS.map((f) => [f, orderQuestions(scored, order, now, f).map(([, q]) => q.rel)]));
  const titles = new Map(scored.map(([, q]) => [q.rel, q.title]));
  return { orders, titles };
}

export interface Showing extends Row {}
export interface Chosen {
  row: Showing;
  stays: string | null;
  pending: boolean;
}

/**
 * The showing `pair` would show in category CAT, or [null, why] (trial.choose with a category given). Pure.
 * RID names a new showing from its match and its two questions.
 */
export async function choose(
  desk: Desk,
  orderText: string | null,
  reposText: string | null,
  rows: Row[],
  qs: Question[],
  now: number,
  rid: (a: string, b: string, aq: string, bq: string) => string,
  cat: string,
): Promise<[Chosen | null, string]> {
  const cats = new Map(qs.map((q) => [q.rel, category(q)]));
  const { orders, titles } = ordersNow(
    desk,
    orderText,
    reposText,
    qs.filter((q) => cats.get(q.rel) === cat),
    now,
  );
  if (titles.size < 2) return [null, `No trial today among the ${NAMES[cat]} questions: fewer than two open.`];
  const pos: Record<string, Map<string, number>> = Object.fromEntries(
    Object.entries(orders).map(([f, o]) => [f, new Map(o.map((q, i) => [q, i]))]),
  );
  const [open, champion] = bracket(rows);
  if (champion !== null || !open.length) {
    return [null, `No trial: the tournament is over${champion ? `, won by ${champion}` : ""}.`];
  }
  const sum = (m: [string, string]) => Object.values(decisive(rows, ...m)).reduce((x, y) => x + y, 0);
  const byVerdicts = open.map((m, i) => ({ m, i, n: sum(m) })).sort((x, y) => x.n - y.n || x.i - y.i).map((x) => x.m);

  const showing = async (a: string, b: string, aq: string, bq: string, place: number, first: string, stays: string | null): Promise<Chosen> => {
    const id = rid(a, b, aq, bq);
    return {
      row: {
        id,
        shown_at: strftime(now, "%Y-%m-%dT%H:%MZ"),
        a,
        b,
        place: String(place),
        first: first || (await seededChoice(id, [a, b])),
        a_question: aq,
        b_question: bq,
        verdict: "",
        remark: "",
        prefers: views(orders, aq, bq),
        category: cat,
      },
      stays,
      pending: false,
    };
  };

  const last = [...rows].reverse().find((r) => isMatch(r) && rowCategory(r, cats) === cat);
  if (last !== undefined) {
    const here = [last["a_question"]!, last["b_question"]!].map((q) => pos["sets"]!.has(q));
    if (here.every(Boolean) && !last["verdict"]) {
      return [{ row: { ...last, category: last["category"] || cat }, stays: null, pending: true }, ""];
    }
    if (here.filter(Boolean).length === 1) {
      const staySlot = here[0] ? "a" : "b";
      const stays = last[`${staySlot}_question`]!;
      let [s, f] = staySlot === "a" ? [last["a"]!, last["b"]!] : [last["b"]!, last["a"]!];
      const wasFirst = last["first"] === s;
      let a = last["a"]!;
      let b = last["b"]!;
      if (!open.some((m) => new Set(m).size === new Set([a, b]).size && m.includes(a) && m.includes(b))) {
        [a, b] = byVerdicts[0]!;
        const pa = pos[a]!.get(stays)!;
        const pb = pos[b]!.get(stays)!;
        s = pb < pa ? b : a;
        f = s === a ? b : a;
      }
      const rest = orders[f]!.filter((q) => q !== stays);
      const nxt =
        rest.find((q) => !(pos[f]!.get(q)! < pos[f]!.get(stays)! && pos[s]!.get(q)! < pos[s]!.get(stays)!)) ?? rest[0]!;
      const [aq, bq] = f === a ? [nxt, stays] : [stays, nxt];
      return [await showing(a, b, aq, bq, pos[f]!.get(nxt)! + 1, wasFirst ? s : f, stays), ""];
    }
  }
  for (const [a, b] of byVerdicts) {
    const oa = orders[a]!;
    const ob = orders[b]!;
    let place: number | null = null;
    for (let i = 0; i < Math.min(oa.length, ob.length); i++) {
      if (oa[i] !== ob[i]) {
        place = i;
        break;
      }
    }
    if (place === null) continue;
    return [await showing(a, b, oa[place]!, ob[place]!, place + 1, "", null), ""];
  }
  return [
    null,
    `No trial today among the ${NAMES[cat]} questions: the formulas in each open match order them the same way.`,
  ];
}

/** The fields of a `--showing`, checked (trial.parse_showing, without an id to match). */
export function parseShowing(text: string): Row {
  const row: Row = {};
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const eq = word.indexOf("=");
    const k = eq === -1 ? word : word.slice(0, eq);
    const v = eq === -1 ? "" : word.slice(eq + 1);
    if (eq === -1 || ![...SHOWING, "pair"].includes(k) || k in row) {
      throw new PyValueError(`--showing: ${repr(word)} is not one of the showing's fields`);
    }
    row[k] = v;
  }
  const blank: Row = Object.fromEntries(HEADER.map((h) => [h, ""]));
  if ("pair" in row) {
    const two = row["pair"]!.split(",");
    delete row["pair"];
    if (Object.keys(row).join() !== "id" || two.length !== 2 || !two.every(Boolean) || two[0] === two[1]) {
      throw new PyValueError("--showing: a pair the front made is `id=… pair=<question>,<question>` and nothing else");
    }
    return { ...blank, id: row["id"]!, first: two[0]!, a_question: two[0]!, b_question: two[1]! };
  }
  const missing = SHOWING.filter((k) => !OPTIONAL.includes(k) && !(k in row));
  if (missing.length) throw new PyValueError(`--showing lacks ${missing.join(", ")}`);
  if (!isFormula(row["a"]!) || !isFormula(row["b"]!) || row["a"] === row["b"]) {
    throw new PyValueError(`--showing: a=${row["a"]} b=${row["b"]} are not two of ${FORMULAS.join(", ")}`);
  }
  if (row["first"] !== row["a"] && row["first"] !== row["b"]) {
    throw new PyValueError(`--showing: first=${row["first"]} is neither a nor b`);
  }
  if (row["category"] && !(CATEGORIES as readonly string[]).includes(row["category"])) {
    throw new PyValueError(`--showing: category=${row["category"]} is not one of ${CATEGORIES.join(", ")}`);
  }
  if (!/^\d+$/.test(row["place"]!)) throw new PyValueError(`--showing: place=${row["place"]} is not a number`);
  if (row["prefers"]) {
    let p: Record<string, string>;
    try {
      p = prefersOf(row);
    } catch {
      p = { "": "" };
    }
    if (Object.entries(p).some(([f, q]) => !isFormula(f) || (q !== row["a_question"] && q !== row["b_question"]))) {
      throw new PyValueError(`--showing: prefers=${row["prefers"]} is not formula:question for its two questions`);
    }
  }
  return { ...blank, ...row };
}

/** The verdict as trial.tsv keeps it, or null when it is none for this showing (trial.as_verdict). */
export function asVerdict(row: Row, verdict: string): string | null {
  const qa = row["a_question"]!;
  const qb = row["b_question"]!;
  if (verdict === "tie" || (verdict.startsWith("neither:") && verdict.slice(8))) return verdict;
  if (isMatch(row)) {
    if (verdict === "A" || verdict === "B") {
      return verdict === "A" ? row["first"]! : row["first"] === row["a"] ? row["b"]! : row["a"]!;
    }
    if (verdict === qa || verdict === qb) return verdict === qa ? row["a"]! : row["b"]!;
    return verdict === row["a"] || verdict === row["b"] ? verdict : null;
  }
  if (verdict === "A" || verdict === "B") return verdict === "A" ? qa : qb;
  return verdict === qa || verdict === qb ? verdict : null;
}
