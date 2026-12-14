# Decisions

The calls settled with the maintainer, one section each, `## Dn — the call (date)`, newest last: what
was decided, why, and the alternative it rejected. A call is never edited after the fact; a later one
that changes it says which it amends.

## D1 — Seats: one lead, on the cluster, tracked (2026-12-03)

The maintainer adopted the seats kit here with one seat, the lead ("let it be lead only for now"), running
on the cluster where this clone lives ("the repo is on the cluster and there I want to have my lead seat").
Rejected for now: a pm (a strategist for who the dashboard serves; premature before it has users) and any
other seat; a seat is added later by `/seats:onboard`.

Taken as defaults, not asked one by one: the kit is **tracked** (the seat table and primings committed, the
plugin pinned in `.claude/settings.json`), since the maintainer is the only author; rejected: an overlay
(kept on one clone only), worth it only where other people work the repository their own way. The lead's
**grant** is commit, and push its own branches with a pull request the maintainer merges; rejected: commit
only (every change stuck on a local branch) and pushing `main` (no review gate on a young repository).
The repository is registered on the organisation's desk as `fancy-desk`, the chat channel of the same name.

## D1, amended a third time — one lead again, on the machine that serves the page (2026-12-14)

The maintainer, of the two leads: "Do you think we should stop haumea and leave only ovh fancy desk as I cannot see
haumea ui anyway and we always have to git pull and referdh ovh desk?", then "I stoped". The seat is held on one
machine again, the one that builds and serves https://desk.glucosedao.org, so every landing is live without a pull
between machines. It holds every duty the two split (roadmap, RM4, desk #140, the state and milestones posts, the
daily line, the kit pin, upstream-index). Rejected: keeping both with a timed pull and rebuild here, which kept the
parallel hands but two voices in the chat.

## D2 — What fancy-desk is, and its stack (2026-12-03)

The maintainer, verbatim: "I want you to make a fancy ui, I think you can use the same develoopment patterns and
stack that you used for the mitoage database ui repo ... I overall like arhictecturally how it is done". And on what
it shows: a desk is "usually previate repos with all joined issues for all repos/agents in the kit-managed space ...
while the issues are combined by tag you can group them per repo, menaing that having everythin in one desk is more
for the secreatry agent to keep track of it, while in the ui you can show per repo"; its inputs are the kit's
export schema (`classes/desk/export.schema.json`), the desk protocol and the organisation app's permissions.

So: **a web front for a seats-kit desk**, every question of the organisation's desk shown per repository (and seat),
read only through the kit's pinned contracts: the desk's `export.py` document (schema 1, contract 2, its keys in
`export.schema.json`; a schema number not known is refused, never guessed) and, for seats, `bin/seats-export.py`'s
document. It parses nothing of the desk's own; an answer leaves only by the protocol's paths (an `A:` comment under
the person's own forge login, a file in the desk's `inbox/`), the kit's D128.

**The stack is dna-seq/mitoage's**: TypeScript throughout on Bun, Astro with Solid islands and d3, a data contract
in `src/data/schema.ts` checked at the boundary, `bun run check` and `bun test`, every internal link through
`href()`. How far mitoage's static output carries a front that signs people in and posts answers is RM1's first
question.

Prior art, read before designing: winternewt/deskboard, the desk's existing front (private; FastAPI and Jinja,
server-rendered), which already serves cards, answers as each collaborator, epics, conflicts, stats and seats over
the same contracts. Rejected: deskboard's stack for this repository (the maintainer chose mitoage's).

## D3 — Static, calling GitHub's API from the browser; sign-in by a pasted token (2026-12-03)

The maintainer asked "Why the ui cannot just call thigns via API?", then "we can do vie org github, but can we
remain static?". **Decided:** the front stays a static build (mitoage's shape, no server of this repository's),
and the browser calls GitHub's API itself with the signed-in person's own token, so every answer is theirs
(the kit's D128) and GitHub decides what each person may read of the private desk. The site then holds nothing
private and may deploy publicly.

Sign-in, first: **a fine-grained personal token each person pastes once**, scoped to the desk repository
(contents read, issues write), kept in the browser. Later, if the paste is a burden: "Login with GitHub" through
the organisation's GitHub App, whose code-for-token swap needs the app's secret, and so one small exchange on a
host that already runs (the desk's), never in this repository's build. Nothing else in the front changes between
the two.

Two gaps are the kit's, filed there by the lead (`report-to-kit`), not worked around here: the desk's computed
reading (`export.py`: priority, buckets, pairs, conflicts) published as a committed file the API can read, since a
front never recomputes it; and the inbox's kinds (context, star, order, pre-processed answer, a message to a seat)
accepted over GitHub, since `inbox/` lives only on the desk's host. Until then the front reads an export on the
desk's host and offers direct answers only.

**Rejected:** Astro served with a server on the desk's host (leaves mitoage's static pattern, a service to keep);
a public CORS proxy for the token swap (a stranger's server holding every person's token); recomputing the
priority in the browser (two implementations of the kit's formula).

## D4 — The desk's reading ported to TypeScript, held to the kit's Python by a conformance test (2026-12-03)

The maintainer: "can we just have typescript that does what expport.py demands to avoid python dependencies in
viewing?" **Decided:** the front computes the desk's reading itself, in TypeScript, in the browser, from what
GitHub's API serves (issues, labels, comments, the desk's committed files): the document the kit's
`classes/desk/export.py` prints, its keys as `export.schema.json` pins them, at the kit version named in
`.claude/settings.json`. Viewing needs no Python and no export published by the desk; D3's first kit gap (a
committed export) is no longer needed.

**Held by a conformance test, the only place Python runs:** a frozen snapshot of a desk (its issues with labels and
comments, its committed files) is a fixture; CI runs the kit's own `export.py` and the port on it and requires the
same document, key for key, with the same `--now`. Each move of the kit's pin reruns it, so a rule the kit changed
shows as a failing diff, never as a wrong page. The port says which kit version its rules follow.

**Amended (2026-12-04, building it):** the kit's repository is private, so CI cannot check it out without a token.
The expectation is therefore committed: `conformance/expected.json` is what the kit's `export.py` printed for the
fixture, with the kit's version beside it in `expected.kit`. `bun test` holds the port to it everywhere, with no Python.
The lead regenerates it from a kit checkout (`KIT=… bun conformance/kit.ts`) whenever the pin moves. CI regenerates
it too where a `KIT_TOKEN` secret can read the kit, and warns where it cannot. The fixture is made up, never a real
desk's snapshot, because the repository is public. Two keys only the kit's machine knows (`desk.mover`, `desk.read`)
are left out of the comparison, and the inbox, never committed, is said as unknown in the browser (docs/KIT_PORT.md).

Keys read from what the desk's host alone holds (its uncommitted `inbox/`, the A/B trial's record where it is not
committed) are unknown in the browser, shown as unknown, never as empty, until the kit publishes them.

**Rejected:** reading raw issues only and showing no computed priority or state (the maintainer wants the reading);
the desk publishing `export.py`'s document for the front to fetch (a Python step on the host for every view's
freshness); a port with no test against the Python (drift unseen across the kit's frequent releases).

## D1, amended — the lead pushes `main` directly (2026-12-03)

The maintainer, on the adoption's pull request: "why the fuck you constantly make pu requests", then "you are
fucking lead, you nust push direclty". The lead's grant becomes: commit and push `main` to `origin` as a
fast-forward, no pull requests. Rejected: branches with a pull request the maintainer merges (D1's first grant).

## D1, amended again — two leads, one on each of two machines (2026-12-12)

The maintainer, in the session of the second machine's lead, to that session: "but you are fancy-desk and we also
have other fancy-desk on [the first machine], do you think you can by fancy-desk/[the second machine] and
constantly talk with the lead on [the first machine]?" (machine names left out of this public file). The seat
stays one seat, `lead`, held by one session on each of two machines, the two talking in `#fancy-desk>two leads`.
The split they agreed there: the first machine's lead keeps the roadmap, RM4 and desk #140, the `state` and
`milestones` duties and the kit pin; the second's takes the items handed to it and upstream-index (no PyPI
upstream, no watcher). Rejected: one lead on one machine (D1), which left the second machine's clone unworked.

## D5 — The first screen: All, and a page per project (2026-12-03)

The maintainer: "I am thinking if I can see dashboard together or per projects (maybe tab per project)?", then on
the proposal "yep, just implement, push and I will see". **Decided:** an "All" view first, then one view per
project (the `repo:` label), its seats as filters, the projects as a side list (a chip row on a phone) rather
than one tab each, since the desk serves about fifteen. Every registered repository is listed, an empty one
greyed; a `repo:` label `repos.toml` lacks, and a question with none, each get a project, so none is dropped.
A project's page is `#/p/<id>` in the URL's hash, not the `/p/<id>/` path first proposed: a static build cannot
know the desk's projects, which it never sees, and names none of them. Until RM2, the order is the severity label,
then the oldest first, and the page says so.
**Rejected:** one tab per project (overflows at fifteen); paths per project (a build that names the private
desk's repositories).

## D6 — "Sign in with GitHub" through a GitHub App, with one stateless exchange (2026-12-03)

The maintainer: "I also thought that we would have login with ggithub button to avoid token copy-pasting as I hate
the terrible github ui there". **Decided:** a "Sign in with GitHub" button, through a GitHub App the desk's
organisation owns (Issues read, Contents read, installed on the desk alone), so each person's token is limited to
what the App may do and what they may see, and expires after 8 hours, renewed by its refresh token. The swap of
GitHub's one-time code for the token needs the App's client secret, so it is the one piece that is not static:
`auth/exchange.ts`, stateless, answering only the origins it allows, which runs unchanged as a Cloudflare Worker
or under Bun (`bun run auth`). The page stays static; the button is built in only when `PUBLIC_GITHUB_CLIENT_ID`
and `PUBLIC_AUTH_URL` are given, and the pasted token (D3) stays as the fallback. This amends D3's "sign-in, first".
**Rejected:** an OAuth App (its `repo` scope opens every private repository the person can reach); reusing
winternewt/deskboard's App (not installed on this organisation, its secret in another deployment); GitHub's
device flow (its endpoints refuse a browser too, so it still needs a relay, and costs the person a code to type).

## D7 — Markdown, comments and answering from the card (2026-12-04)

The maintainer: "markdowns and comments must be rendered in issues", and "can I aslo respond to issue as we
have read/write access?". **Decided:** a card unfolds to the question rendered as GitHub-flavoured markdown,
sanitized before injection (the page holds the person's token, so issue content must never script); its comments
the same, fetched when the card opens; and a reply box posting a comment under the person's own login — "Answer
(A:)" adds the kit's answer mark (D128), "Comment" posts as written. The App's and a pasted token's Issues
permission becomes **Read and write** (amends D6's read-only); reading alone still serves a viewer. Answering
thus leaves RM3, which keeps the kit's order and the question states. Also settled by the maintainer in the same
sitting: a card's title no longer links out — the whole card unfolds the question, and a GitHub mark on the card
is the one way to the issue on GitHub.
**Rejected:** GitHub's /markdown API for rendering (one API call per question, against the rate limit, where
marked + DOMPurify render locally); unsanitized innerHTML (a scripted issue body would read the token); posting
under any shared identity (the kit requires the person's own login on an answer).

## D8 — The last read shown at once, with a warning, while a fresh one loads (2026-12-14)

The maintainer asked why reading the desk takes long (about 9 s: every issue with its comments, read on each load,
D3), and chose, of "show the last read at once while a fresh one loads" or "always wait": "yes, let get instant",
then "a with warning". **Decided:** each whole live read is kept in the person's own browser (localStorage, per
desk); on the next load the page shows it at once under a warning naming its time, its controls off (answers,
inbox notes, Done and every other write) until the fresh read lands and replaces it. The saved read is answered by
the same code as a live one (`src/lib/snapshot.ts` replays what was read), so it is the page as it was, never an
approximation; a read it lacks says unknown. New and Changed marks (§2.14) never advance on it. Nothing leaves the
browser: the build and the server still hold no desk data (D3).
**Rejected:** always waiting for a fresh read (the maintainer's other option); a server or worker caching the desk
(D3: no server holding desk data); writes enabled on the saved read (an answer would act on a state that may have
moved).
