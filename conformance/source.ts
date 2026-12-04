/**
 * A desk source over the fixture as written on disk (conformance/fixture.ts): the desk's folder, a git repository
 * holding order.toml's history, and the fake gh's issue pages, read as the kit reads them.
 */

import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { cut, type IssueNode, type ReactionNode } from "../src/lib/kit/forge";
import type { DeskSource } from "../src/lib/kit/export";

function nodes(gh: string, state: "OPEN" | "CLOSED"): IssueNode[] {
  const name = state === "CLOSED" && existsSync(join(gh, "graphql-closed.json")) ? "graphql-closed.json" : "graphql.json";
  const doc = JSON.parse(readFileSync(join(gh, name), "utf8")) as {
    data: { repository: { issues: { nodes: IssueNode[] } } };
  };
  return doc.data.repository.issues.nodes.map((n) => ({ ...n, state: n.state || state }));
}

export function fsSource(desk: string, gh: string): DeskSource {
  const git = (...args: string[]) => {
    try {
      return { ok: true, out: execFileSync("git", ["-C", desk, ...args], { encoding: "utf8", stdio: "pipe" }) };
    } catch (e) {
      return { ok: false, out: String((e as { stderr?: string }).stderr ?? e) };
    }
  };
  return {
    where: desk,
    async file(path) {
      const p = join(desk, path);
      return existsSync(p) ? readFileSync(p, "utf8") : null;
    },
    async issues(_repo, state) {
      return cut(nodes(gh, state));
    },
    async reactions(_repo, state) {
      return new Map<number, ReactionNode[]>(nodes(gh, state).map((n) => [n.number, [...(n.reactions?.nodes ?? [])]]));
    },
    async orderHistory() {
      const log = git("log", "--reverse", "--format=%H %cI", "--", "order.toml");
      if (!log.ok) return `the desk folder's history cannot be read: ${log.out.trim()}`;
      const out: { sha: string; at: string; text: string | null }[] = [];
      for (const line of log.out.split("\n").filter(Boolean)) {
        const [sha, at] = [line.slice(0, line.indexOf(" ")), line.slice(line.indexOf(" ") + 1)];
        const listed = git("ls-tree", "--name-only", sha, "--", "order.toml");
        if (listed.ok && !listed.out.trim()) {
          out.push({ sha, at, text: null });
          continue;
        }
        const shown = git("show", `${sha}:order.toml`);
        if (!listed.ok || !shown.ok) {
          return `order.toml at ${sha.slice(0, 12)} cannot be read: ${(listed.ok ? shown : listed).out.trim()}`;
        }
        out.push({ sha, at, text: shown.out });
      }
      return out;
    },
    async inbox() {
      const d = join(desk, "inbox");
      if (!existsSync(d) || !statSync(d).isDirectory()) return [];
      return readdirSync(d)
        .filter((name) => statSync(join(d, name)).isFile())
        .map((name) => {
          const bytes = readFileSync(join(d, name));
          try {
            return { name, text: new TextDecoder("utf-8", { fatal: true }).decode(bytes) };
          } catch {
            return { name, text: null };
          }
        });
    },
    async mover() {
      return "unknown: the kit's record of its mover is on the machine that runs it";
    },
    readAge() {
      return { checked: null, whole: {} };
    },
  };
}
