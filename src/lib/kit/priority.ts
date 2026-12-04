/**
 * The desk's candidate orderings (classes/desk/priority.py): sets, points, relative and hybrid. Every one puts an
 * unfinished question first and then S1 from any project; after that they differ, as the kit's module says.
 *
 * Ported from agent-seat-blueprints (MIT License, Copyright (c) 2026 winternewt); see docs/KIT_PORT.md.
 */

import type { Order, Question } from "./deskfile";
import { dayOf, days, sortedBy } from "./py";

export const FORMULAS = ["sets", "points", "relative", "hybrid"] as const;
export type Formula = (typeof FORMULAS)[number];
const TAG_SHIFT: Record<string, number> = { production: 0, development: 1, idea: 2 };
const FLOOR: Record<string, number> = { process: 3, habit: 2 };
const [W_SEV, W_URG, W_RANK, W_AGE, AGE_CAP_WEEKS] = [3, 2, 2, 1, 4];
const [SOON_DAYS, WEEK_DAYS, AGEING_DAYS] = [2, 7, 7];

export type Score = [number, number];

const tagOf = (q: Question) => (q.fields["tag"] ?? "").trim().toLowerCase();

function severity(q: Question): number {
  return Math.min(4, q.severity! + (TAG_SHIFT[tagOf(q)] ?? 0));
}

function floor(q: Question): number | null {
  return FLOOR[tagOf(q)] ?? null;
}

/** (today's P, urgency), or null when the question is unfinished. */
export function score(q: Question, now: number): Score | null {
  if (q.problem) return null;
  const daysLeft = q.deadline !== null ? q.deadline - dayOf(now) : null;
  let urgency: number;
  if (q.blocked || (daysLeft !== null && daysLeft <= SOON_DAYS)) urgency = 1;
  else if (daysLeft !== null && daysLeft <= WEEK_DAYS) urgency = 2;
  else urgency = 3;
  let p = Math.min(severity(q) + urgency - 1, 5);
  const raised = Math.floor(Math.max(days(now - q.asked!), 0) / AGEING_DAYS);
  p = Math.max(p - raised, Math.min(p, 2));
  const f = floor(q);
  return [f === null ? p : Math.min(p, f), urgency];
}

export function level(q: Question, order: Order): number | null {
  return order.rank.size ? (order.rank.get(q.repo) ?? null) : null;
}

function inputs(q: Question, s: Score, order: Order, now: number): [number, number, number, number] {
  const ranks = [...order.rank.values()];
  const bottom = (ranks.length ? Math.min(...ranks) : 1) - 1;
  const lv = level(q, order);
  const f = floor(q);
  const sev = f === null ? severity(q) : Math.min(severity(q), f - s[1] + 1);
  return [4 - sev, 3 - s[1], lv === null ? bottom : lv, Math.min(Math.max(days(now - q.asked!), 0) / 7, AGE_CAP_WEEKS)];
}

function points(x: number[], withProject = true): number {
  return W_SEV * x[0]! + W_URG * x[1]! + (withProject ? W_RANK * x[2]! : 0) + W_AGE * x[3]!;
}

function standing(values: number[]): number[] {
  const n = values.length;
  if (n < 2 || new Set(values).size === 1) return values.map(() => 0);
  return values.map(
    (v) => (values.filter((w) => w < v).length + (values.filter((w) => w === v).length - 1) / 2) / (n - 1),
  );
}

export type Scored = [Score | null, Question];

/** The questions in the formula's order; each keeps its (P, urgency) score (priority.order_questions). */
export function orderQuestions(scored: Scored[], order: Order, now: number, formula: string): Scored[] {
  if (!(FORMULAS as readonly string[]).includes(formula)) {
    throw new Error(`no formula '${formula}'; one of ${FORMULAS.join(", ")}`);
  }
  const done = scored.filter((x): x is [Score, Question] => x[0] !== null);
  const xs = new Map<Question, number[]>(done.map(([s, q]) => [q, inputs(q, s, order, now)]));
  const rel = new Map<Question, number>();
  if (formula === "relative" && done.length) {
    const cols = [0, 1, 2, 3].map((i) => standing(done.map(([, q]) => xs.get(q)![i]!)));
    const total = W_SEV + W_URG + W_RANK + W_AGE;
    const weights = [W_SEV / total, W_URG / total, W_RANK / total, W_AGE / total];
    done.forEach(([, q], j) => {
      let sum = 0;
      weights.forEach((w, i) => (sum += w * cols[i]![j]!));
      rel.set(q, sum);
    });
  }
  const ranks = [...order.rank.values()];
  const top = ranks.length ? Math.max(...ranks) : 0;
  const key = ([s, q]: Scored): (number | string)[] => {
    const tail = [q.deadline ?? Infinity, q.asked ?? Infinity, q.handle];
    if (s === null) return [0, 0, "", 0, ...tail];
    if (q.severity === 1) return [1, 0, "", s[0], ...tail];
    const lv = level(q, order);
    const project = !order.rank.size ? 0 : lv === null ? 3 + top : 2 + top - lv;
    const pool = order.rank.size && lv === null ? q.repo : "";
    if (formula === "sets") return [2, project, pool, s[0], ...tail];
    if (formula === "points") return [2, 0, "", -points(xs.get(q)!), ...tail];
    if (formula === "relative") return [2, 0, "", -rel.get(q)!, ...tail];
    if (s[1] === 1) return [2, 0, "", -points(xs.get(q)!, false), ...tail];
    return [3, project, pool, -points(xs.get(q)!, false), ...tail];
  };
  return sortedBy(scored, key);
}
