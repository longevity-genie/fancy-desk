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
