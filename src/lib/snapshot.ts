/**
 * The last read of the desk, kept in this browser, so the page can show it at once while a fresh read loads (D8).
 * `recording` wraps the live source and notes what each read returned; `replaying` answers the same reads from that
 * record, and says ForgeError for any read the record lacks (the kit's reading then says unknown, never empty). The
 * record is only ever shown as what it is: a read from a past time, its time on the page, writes off until the fresh
 * read lands.
 */

import type { DeskSource } from "./kit/export";
import { ForgeError, type IssueNode, type ReactionNode } from "./kit/forge";

type State = "OPEN" | "CLOSED";

export interface Snapshot {
  v: 1;
  desk: string;
  /** When the live read began, ISO-8601 UTC. */
  at: string;
  login: string | null;
  /** The REST reads of the page itself (deskFile), by path. */
  rest: Record<string, string | null>;
  /** The source's committed-file reads, by path. */
  files: Record<string, string | null>;
  issues: Partial<Record<State, IssueNode[]>>;
  reactions: Partial<Record<State, [number, ReactionNode[]][]>>;
  orderHistory?: { sha: string; at: string; text: string | null }[] | string;
  inbox?: { name: string; text: string | null }[] | string;
  mover?: string;
  readAge?: { checked: string | null; whole: Record<string, string | null> };
}

export function emptySnapshot(desk: string, at: Date): Snapshot {
  return { v: 1, desk, at: at.toISOString(), login: null, rest: {}, files: {}, issues: {}, reactions: {} };
}

/** The desk's reads as BASE answers them, each answer of the desk's own issues repository noted in SNAP. */
export function recording(base: DeskSource, desk: string, snap: Snapshot): DeskSource {
  const note = <T>(p: Promise<T>, put: (v: T) => void): Promise<T> =>
    p.then((v) => {
      put(v);
      return v;
    });
  return {
    ...base,
    file: (path) => note(base.file(path), (v) => (snap.files[path] = v)),
    issues: (repo, state) => (repo === desk ? note(base.issues(repo, state), (v) => (snap.issues[state] = v)) : base.issues(repo, state)),
    reactions: (repo, state) =>
      repo === desk
        ? note(base.reactions(repo, state), (v) => (snap.reactions[state] = [...v].sort(([a], [b]) => a - b)))
        : base.reactions(repo, state),
    orderHistory: () => note(base.orderHistory(), (v) => (snap.orderHistory = v)),
    inbox: () => note(base.inbox(), (v) => (snap.inbox = v)),
    mover: (d) => note(base.mover(d), (v) => (snap.mover = v)),
    readAge: () => (snap.readAge = base.readAge()),
  };
}

/** The reads SNAP noted, answered again; a read it did not note is ForgeError, as an unreadable forge would be. */
export function replaying(snap: Snapshot): DeskSource {
  const missing = (what: string) => new ForgeError(`${what} is not in the saved read of ${snap.at}`);
  const has = <K extends string, V>(rec: Partial<Record<K, V>>, k: K) => Object.prototype.hasOwnProperty.call(rec, k);
  return {
    where: snap.desk,
    file: async (path) => {
      if (!has(snap.files, path)) throw missing(path);
      return snap.files[path]!;
    },
    issues: async (repo, state) => {
      const got = repo === snap.desk ? snap.issues[state] : undefined;
      if (got === undefined) throw missing(`the ${state.toLowerCase()} issues of ${repo}`);
      return structuredClone(got);
    },
    reactions: async (repo, state) => {
      const got = repo === snap.desk ? snap.reactions[state] : undefined;
      if (got === undefined) throw missing(`the ${state.toLowerCase()} reactions of ${repo}`);
      return new Map(structuredClone(got));
    },
    orderHistory: async () => snap.orderHistory ?? `the order history is not in the saved read of ${snap.at}`,
    inbox: async () => snap.inbox ?? `unknown: the inbox is not in the saved read of ${snap.at}`,
    mover: async () => snap.mover ?? `unknown: the mover's record is not in the saved read of ${snap.at}`,
    readAge: () => snap.readAge ?? { checked: null, whole: { CLOSED: null, OPEN: null } },
  };
}

const KEY = (desk: string) => `fancy-desk:last-read:${desk}`;

/** The saved read of DESK, or null: none, another shape, or not readable (a broken one is dropped). */
export function loadSnapshot(store: Pick<Storage, "getItem" | "removeItem">, desk: string): Snapshot | null {
  const raw = store.getItem(KEY(desk));
  if (raw === null) return null;
  try {
    const s = JSON.parse(raw) as Snapshot;
    if (s.v === 1 && s.desk === desk && typeof s.at === "string") return s;
  } catch {
    // fall through: a record that does not parse is dropped below
  }
  store.removeItem(KEY(desk));
  return null;
}

/** Keeps SNAP for its desk; returns why not when the browser refuses (its storage full), else null. */
export function saveSnapshot(store: Pick<Storage, "setItem" | "removeItem">, snap: Snapshot): string | null {
  try {
    store.setItem(KEY(snap.desk), JSON.stringify(snap));
    return null;
  } catch (e) {
    store.removeItem(KEY(snap.desk));
    return `the last read was not kept in this browser: ${(e as Error).message}`;
  }
}
