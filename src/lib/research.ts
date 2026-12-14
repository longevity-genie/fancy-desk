/**
 * A research repository's `docs/RESEARCH.md`, read by the research format (docs/RESEARCH_FORMAT.md): its questions,
 * and under each its observations, explanations, baselines and arms, each with its one-line fields. What does not
 * read is listed as a problem, never dropped in silence.
 */

export const NODE_KINDS = ["Observation", "Explanation", "Baseline", "Arm"] as const;
export type NodeKind = (typeof NODE_KINDS)[number];

export interface ResearchNode {
  kind: NodeKind;
  id: string;
  title: string;
  /** field name to its one line; a `Verdict (id)` line keeps its parenthesis in the name */
  fields: Record<string, string>;
}

export interface ResearchQuestion {
  id: string;
  title: string;
  fields: Record<string, string>;
  nodes: ResearchNode[];
}

export interface Research {
  /** the version on the file's `format:` line, null when it has none */
  format: string | null;
  glossary: string | null;
  questions: ResearchQuestion[];
  /** lines that could not be read, each with its line number */
  problems: string[];
}

const QUESTION = /^## (.+?)\s*\{#([a-z0-9][a-z0-9-]*)\}\s*$/;
const NODE = /^### (\w+): (.+?)\s*\{#([a-z0-9][a-z0-9-]*)\}\s*$/;
const FIELD = /^\*\*([^*]+?):\*\*\s*(.*)$/;

/** Parse TEXT. Fields with no value are kept out, as the format says to leave them out. */
export function parseResearch(text: string): Research {
  const out: Research = { format: null, glossary: null, questions: [], problems: [] };
  let q: ResearchQuestion | null = null;
  let node: ResearchNode | null = null;
  let fence = false;
  for (const [i, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.trimEnd();
    if (line.startsWith("```")) {
      fence = !fence;
      continue;
    }
    if (fence) continue;
    const f = /^format:\s*research\s+(\S+)/.exec(line);
    if (f) {
      out.format = f[1]!;
      continue;
    }
    const g = /^glossary:\s*(.+)$/.exec(line);
    if (g) {
      out.glossary = g[1]!;
      continue;
    }
    const qm = QUESTION.exec(line);
    if (qm) {
      q = { id: qm[2]!, title: qm[1]!, fields: {}, nodes: [] };
      out.questions.push(q);
      node = null;
      continue;
    }
    if (line.startsWith("## ")) {
      out.problems.push(`line ${i + 1}: a question heading without an id made from words: ${line}`);
      q = null;
      node = null;
      continue;
    }
    const nm = NODE.exec(line);
    if (nm) {
      if (q === null) {
        out.problems.push(`line ${i + 1}: a ${nm[1]} outside any question`);
        continue;
      }
      if (!(NODE_KINDS as readonly string[]).includes(nm[1]!)) {
        out.problems.push(`line ${i + 1}: an unknown kind "${nm[1]}"`);
        node = null;
        continue;
      }
      node = { kind: nm[1] as NodeKind, id: nm[3]!, title: nm[2]!, fields: {} };
      q.nodes.push(node);
      continue;
    }
    if (line.startsWith("### ")) {
      out.problems.push(`line ${i + 1}: a heading without a kind or an id made from words: ${line}`);
      node = null;
      continue;
    }
    const fm = FIELD.exec(line);
    if (fm) {
      const target = node ?? q;
      if (target === null) continue;
      const value = fm[2]!.trim();
      if (value !== "" && !(fm[1]! in target.fields)) target.fields[fm[1]!] = value;
    }
  }
  return out;
}

/** An arm's verdict as one of the format's values, or null when it has none yet. */
export type Verdict = "supports" | "contradicts" | "real but under the bar" | "no effect" | "inconclusive";

const VERDICTS: Verdict[] = ["real but under the bar", "supports", "contradicts", "no effect", "inconclusive"];

/** The verdict an arm's fields give: its `Verdict` line, else its first `Verdict (id)` line; null when unscored. */
export function verdictOf(n: ResearchNode): Verdict | null {
  const line = n.fields["Verdict"] ?? Object.entries(n.fields).find(([k]) => k.startsWith("Verdict ("))?.[1];
  if (line === undefined) return null;
  const low = line.toLowerCase();
  return VERDICTS.find((v) => low.startsWith(v)) ?? null;
}

/** A question's state word (`open`, `waiting`, `answered`, `dropped`) and what follows its colon, if anything. */
export function stateOf(q: ResearchQuestion): { word: string; why: string | null } {
  const s = q.fields["State"] ?? "";
  const i = s.indexOf(":");
  const word = (i === -1 ? s : s.slice(0, i)).trim().toLowerCase() || "unknown";
  return { word, why: i === -1 ? null : s.slice(i + 1).trim() || null };
}

/** Whether a question waits on the owner: its `Needs` names something other than nothing. */
export function needsOwner(q: ResearchQuestion): string | null {
  const n = q.fields["Needs"];
  if (n === undefined || /^nothing\b/i.test(n)) return null;
  return n;
}
