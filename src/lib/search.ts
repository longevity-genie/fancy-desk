/**
 * Typed search (the rewrite specification's V15): a term of words and `key:value` filters, parsed, refused in words
 * when it cannot mean anything, then matched against the desk's records. Keys: type, priority, repo, seat, label, one
 * value each; double quotes group words. A token whose key is not all letters, or whose value starts with `//` (a
 * link), is plain text.
 */

export const TYPES = ["question", "move", "conflict", "epic", "closed"] as const;
export type RecordType = (typeof TYPES)[number];
const KEYS = ["type", "priority", "repo", "seat", "label"] as const;
type Key = (typeof KEYS)[number];

export interface Search {
  /** the words left after the filters, lower-cased, each to be found somewhere in the record */
  words: string[];
  /** an exact number asked for (`12` or `#12`), else null */
  number: number | null;
  types: RecordType[];
  priority: number | null;
  repo: string | null;
  seat: string | null;
  label: string | null;
}

/** Split a term into tokens, double quotes grouping; null when a quote is left open. */
function tokens(term: string): string[] | null {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  let any = false;
  for (const ch of term) {
    if (ch === '"') {
      quoted = !quoted;
      any = true;
    } else if (/\s/.test(ch) && !quoted) {
      if (cur !== "" || any) out.push(cur);
      cur = "";
      any = false;
    } else cur += ch;
  }
  if (quoted) return null;
  if (cur !== "" || any) out.push(cur);
  return out;
}

/** Parse TERM (at most 200 characters, trimmed): the search, or the refusal to show in its place. */
export function parseSearch(term: string): Search | { error: string } {
  const toks = tokens(term.trim().slice(0, 200));
  if (toks === null) return { error: "Close the quotation marks in your search." };
  const given = new Map<Key, string[]>();
  const words: string[] = [];
  for (const t of toks) {
    const m = /^([A-Za-z]+):(.*)$/.exec(t);
    if (m === null || m[2]!.startsWith("//")) {
      if (t !== "") words.push(t.toLowerCase());
      continue;
    }
    const key = m[1]!.toLowerCase();
    if (!(KEYS as readonly string[]).includes(key)) return { error: `Unknown filter ${key}. Try type, priority, label, repo or seat.` };
    const list = given.get(key as Key) ?? [];
    list.push(m[2]!);
    given.set(key as Key, list);
  }
  const one = (k: Key): string | null | { error: string } => {
    const v = given.get(k);
    if (v === undefined) return null;
    if (v.length !== 1 || v[0] === "") return { error: `Give ${k} one value.` };
    return v[0]!;
  };
  const vals: Partial<Record<Key, string | null>> = {};
  for (const k of KEYS) {
    const v = one(k);
    if (v !== null && typeof v === "object") return v;
    vals[k] = v;
  }
  let types: RecordType[] = [...TYPES];
  if (vals.type) {
    const t = vals.type.toLowerCase();
    if (!(TYPES as readonly string[]).includes(t)) return { error: `Available types are ${TYPES.join(", ")}.` };
    types = [t as RecordType];
  }
  let priority: number | null = null;
  if (vals.priority) {
    const m = /^p?([1-5])$/i.exec(vals.priority);
    if (m === null) return { error: "Use priority:P1 through priority:P5." };
    priority = Number(m[1]);
  }
  const open: RecordType[] = ["question", "move", "conflict"];
  if (priority !== null || vals.label) {
    types = types.filter((t) => open.includes(t));
    if (types.length === 0) return { error: "Priority and label only apply to open questions, moves and conflicts." };
  }
  let number: number | null = null;
  if (words.length === 1) {
    const m = /^#?([1-9]\d{0,9})$/.exec(words[0]!);
    if (m) number = Number(m[1]);
  }
  return {
    words: number === null ? words : [],
    number,
    types,
    priority,
    repo: vals.repo?.toLowerCase() ?? null,
    seat: vals.seat?.toLowerCase() ?? null,
    label: vals.label?.toLowerCase() ?? null,
  };
}

/** One record a search can find. `priority` and `labels` exist for open questions only. */
export interface Findable {
  type: RecordType;
  number: number;
  title: string;
  text: string;
  repo: string | null;
  seat: string | null;
  labels: string[];
  priority: number | null;
}

/** Whether a record passes every part of the search: the type, each filter in any case, and every word somewhere. */
export function matches(s: Search, r: Findable): boolean {
  if (!s.types.includes(r.type)) return false;
  if (s.number !== null) return r.number === s.number;
  if (s.repo !== null && (r.repo ?? "").toLowerCase() !== s.repo) return false;
  if (s.seat !== null && (r.seat ?? "").toLowerCase() !== s.seat) return false;
  if (s.label !== null && !r.labels.some((l) => l.toLowerCase() === s.label)) return false;
  if (s.priority !== null && r.priority !== s.priority) return false;
  const hay = `#${r.number} ${r.title} ${r.text} ${r.repo ?? ""}/${r.seat ?? ""}`.toLowerCase();
  return s.words.every((w) => hay.includes(w));
}
