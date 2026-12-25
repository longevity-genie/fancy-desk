/**
 * The desk source the page uses: the desk read from GitHub's API with the person's token, from the browser. Issues
 * and reactions by the kit's own GraphQL queries (the inbox's forge submissions and their receipts among them); the
 * committed files and order.toml's history by REST. What only the machine running the kit holds is said as unknown:
 * the files of the clone's inbox/ (never committed), the mover's record. The read is fresh, so its age is the time it
 * was made.
 */

import type { DeskSource } from "./export";
import { fetchAllReactions, fetchIssues, fetchReactions, ForgeError, githubGraphQL } from "./forge";
import { iso } from "./py";

const API = "https://api.github.com";

export function githubSource(token: string, desk: string): DeskSource {
  const gql = githubGraphQL(token);
  const at = Date.now();
  const stamp = iso(at)!.replace(/\.\d+/, "").replace("+00:00", "Z");
  const rest = async (path: string, raw = false): Promise<Response> => {
    try {
      return await fetch(`${API}/${path}`, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: raw ? "application/vnd.github.raw" : "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
        },
      });
    } catch (e) {
      throw new ForgeError(`the forge could not be reached: ${(e as Error).message}`);
    }
  };
  const fileAt = async (path: string, ref?: string): Promise<string | null> => {
    const res = await rest(`repos/${desk}/contents/${path}${ref ? `?ref=${ref}` : ""}`, true);
    if (res.status === 404) return null;
    if (!res.ok) throw new ForgeError(`${desk}/${path}: the forge said ${res.status}`);
    return res.text();
  };
  return {
    where: desk,
    file: (path) => fileAt(path),
    issues: (repo, state) => fetchIssues(gql, repo, state),
    reactions: (repo, state) => fetchReactions(gql, repo, state),
    allReactions: (repo, state) => fetchAllReactions(gql, repo, state),
    async orderHistory() {
      const commits: { sha: string; at: string }[] = [];
      for (let page = 1; ; page++) {
        const res = await rest(`repos/${desk}/commits?path=order.toml&per_page=100&page=${page}`);
        if (!res.ok) return `the desk's history cannot be read: the forge said ${res.status}`;
        const got = (await res.json()) as { sha: string; commit: { committer: { date: string } } }[];
        commits.push(...got.map((c) => ({ sha: c.sha, at: c.commit.committer.date })));
        if (got.length < 100) break;
      }
      const out: { sha: string; at: string; text: string | null }[] = [];
      for (const c of commits.reverse()) {
        try {
          out.push({ ...c, text: await fileAt("order.toml", c.sha) });
        } catch (e) {
          return `order.toml at ${c.sha.slice(0, 12)} cannot be read: ${(e as Error).message}`;
        }
      }
      return out;
    },
    async inbox() {
      return "unknown: the files of the desk's inbox/ are never committed, so only its forge submissions are read here; the files are read on the machine whose clone holds them";
    },
    async mover() {
      return "unknown: the kit keeps its record of the mover's runs on the machine that runs it";
    },
    readAge() {
      return { checked: stamp, whole: { CLOSED: stamp, OPEN: stamp } };
    },
  };
}
