/**
 * GitHub's REST API, called from the browser with the person's own token (docs/DECISIONS.md D3). Every read is
 * the person's: GitHub decides what of the private desk they may see. Nothing is cached outside the browser.
 */
import type { RawIssue } from "./desk";

const API = "https://api.github.com";

/** A refused or failed read: `why` in words, `path` the API path it concerned (empty when none). */
export class GitHubError extends Error {
  constructor(
    readonly why: string,
    readonly status: number,
    readonly path = "",
  ) {
    super(path ? `${path}: ${why}` : why);
  }
}

function headers(token: string): HeadersInit {
  return {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "X-GitHub-Api-Version": "2022-11-28",
  };
}

async function get(token: string, path: string): Promise<Response> {
  const res = await fetch(`${API}${path}`, { headers: headers(token) });
  if (!res.ok) {
    const why =
      res.status === 401
        ? "the token was refused (expired, or mistyped)"
        : res.status === 404
          ? "not found, or this sign-in may not read it (a fine-grained token must name the desk repository; for Sign in with GitHub, the App must be installed on it)"
          : res.status === 403
            ? "forbidden: this sign-in lacks a permission (Issues: Read and Contents: Read; for Sign in with GitHub, the App's and its installation's), or the API's rate limit is spent"
            : `HTTP ${res.status}`;
    throw new GitHubError(why, res.status, path);
  }
  return res;
}

/** A file of the desk's default branch as text, or null when the desk has none at that path. */
export async function deskFile(token: string, desk: string, path: string): Promise<string | null> {
  try {
    const res = await fetch(`${API}/repos/${desk}/contents/${path}`, {
      headers: { ...headers(token), Accept: "application/vnd.github.raw+json" },
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new GitHubError(`HTTP ${res.status}`, res.status, path);
    return await res.text();
  } catch (e) {
    if (e instanceof GitHubError) throw e;
    throw new GitHubError((e as Error).message, 0, path);
  }
}

/**
 * A file of any repository as text, at REF (a branch or tag; the default branch when omitted), or null when GitHub
 * answers 404: no such file, or a repository this sign-in may not read (GitHub does not say which).
 */
export async function repoFile(token: string, repo: string, path: string, ref?: string): Promise<string | null> {
  const q = ref === undefined ? "" : `?ref=${encodeURIComponent(ref)}`;
  try {
    const res = await fetch(`${API}/repos/${repo}/contents/${path}${q}`, {
      headers: { ...headers(token), Accept: "application/vnd.github.raw+json" },
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new GitHubError(`HTTP ${res.status}`, res.status, path);
    return await res.text();
  } catch (e) {
    if (e instanceof GitHubError) throw e;
    throw new GitHubError((e as Error).message, 0, path);
  }
}

/** One comment of an issue, reduced to what the front shows. */
export interface RawComment {
  user: { login?: string } | null;
  created_at: string;
  body: string | null;
}

/** Every comment of one issue, oldest first as GitHub serves them, page by page. */
export async function issueComments(token: string, desk: string, issue: number): Promise<RawComment[]> {
  const out: RawComment[] = [];
  for (let page = 1; page < 100; page++) {
    const res = await get(token, `/repos/${desk}/issues/${issue}/comments?per_page=100&page=${page}`);
    const batch = (await res.json()) as RawComment[];
    out.push(...batch);
    if (batch.length < 100) break;
  }
  return out;
}

/** Posts one comment under the signed-in person's own login. Needs Issues: Read and write. */
export async function postComment(token: string, desk: string, issue: number, body: string): Promise<void> {
  const path = `/repos/${desk}/issues/${issue}/comments`;
  const res = await fetch(`${API}${path}`, {
    method: "POST",
    headers: { ...headers(token), "Content-Type": "application/json" },
    body: JSON.stringify({ body }),
  });
  if (!res.ok) {
    const why =
      res.status === 403 || res.status === 404
        ? "refused: this sign-in may not write issues (the App or token needs Issues: Read and write on the desk)"
        : `HTTP ${res.status}`;
    throw new GitHubError(why, res.status, path);
  }
}

/** The login the token belongs to, shown so the person sees whose reads these are. */
export async function whoAmI(token: string): Promise<string> {
  const res = await get(token, "/user");
  const user = (await res.json()) as { login: string };
  return user.login;
}

async function send(token: string, method: string, path: string, body: unknown): Promise<Response> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { ...headers(token), "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const why =
      res.status === 403 || res.status === 404
        ? "refused: this sign-in may not write issues (the App or token needs Issues: Read and write on the desk)"
        : res.status === 422
          ? "refused by GitHub as malformed (a label the desk lacks cannot be added by a sign-in that may not create labels)"
          : `HTTP ${res.status}`;
    throw new GitHubError(why, res.status, path);
  }
  return res;
}

/** Adds labels to an issue, as the signed-in person. */
export async function addLabels(token: string, desk: string, issue: number, labels: string[]): Promise<void> {
  await send(token, "POST", `/repos/${desk}/issues/${issue}/labels`, { labels });
}

/** Takes one label off an issue; one already gone is no failure. */
export async function removeLabel(token: string, desk: string, issue: number, label: string): Promise<void> {
  const path = `/repos/${desk}/issues/${issue}/labels/${encodeURIComponent(label)}`;
  const res = await fetch(`${API}${path}`, { method: "DELETE", headers: headers(token) });
  if (!res.ok && res.status !== 404) throw new GitHubError(`HTTP ${res.status}`, res.status, path);
}

/** Opens an issue on the desk as the signed-in person, with its labels; its number. */
export async function createIssue(token: string, desk: string, title: string, body: string, labels: string[]): Promise<number> {
  const res = await send(token, "POST", `/repos/${desk}/issues`, { title, body, labels });
  return ((await res.json()) as { number: number }).number;
}

/** Closes an issue the person opened, as not planned, after a comment saying why. */
export async function closeIssue(token: string, desk: string, issue: number, why: string): Promise<void> {
  await postComment(token, desk, issue, why);
  await send(token, "PATCH", `/repos/${desk}/issues/${issue}`, { state: "closed", state_reason: "not_planned" });
}

/** One page of the desk's closed issues, the most recently updated first (100 a page), pull requests included. */
export async function closedIssues(token: string, desk: string, page: number): Promise<RawIssue[]> {
  const res = await get(token, `/repos/${desk}/issues?state=closed&sort=updated&direction=desc&per_page=100&page=${page}`);
  return (await res.json()) as RawIssue[];
}

/** Deletes one comment of the desk's issues, as the signed-in person (GitHub lets them delete their own). */
export async function deleteComment(token: string, desk: string, comment: number): Promise<void> {
  const path = `/repos/${desk}/issues/comments/${comment}`;
  const res = await fetch(`${API}${path}`, { method: "DELETE", headers: headers(token) });
  if (!res.ok) {
    throw new GitHubError(res.status === 403 || res.status === 404 ? "refused: this sign-in may not delete that comment" : `HTTP ${res.status}`, res.status, path);
  }
}

/** The signed-in person's thumbs-up on an issue: the owner's stamp "seen, I'm content", which the kit reads back. */
export async function thumbsUp(token: string, desk: string, issue: number): Promise<void> {
  await send(token, "POST", `/repos/${desk}/issues/${issue}/reactions`, { content: "+1" });
}
