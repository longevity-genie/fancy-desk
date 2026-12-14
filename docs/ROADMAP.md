# Roadmap

Open work only, in order. Each item is a section `## RMn — name` with a line saying its state and its
owner. A done item leaves this file; `docs/CHANGELOG.md` says what landed.

## RM4 — The page's writes tried once on the live desk

**State:** blocked: desk #164 (https://github.com/longevity-genie/desk/issues/164), a sitting with the maintainer; each
write posts on the real desk under their login, so it cannot be built unattended. **Owner:** lead.

Every question page of the kit's desk front specification is built, and seen headless read only. No write has been
tried live: an answer and a collaborator's answer, each inbox kind (context, note, message to the asker, desk note,
order, star), a Done, Undo, Pause and the stamp, each read back through the kit's own reading afterwards.

## RM5 — The desk rewritten on the ideas of the kit's rewrite specification

**State:** urgent (the maintainer asked, 2026-12-14, in `#fancy-desk>general chat`: "rewrite the desk according to
ideas" of the kit's `DESK_FRONT_REWRITE.md`, "do not take all of them literally"). **Owner:** lead (the second
machine's). Each page is shown to the maintainer as a picture before it is built.

Taken, in order; fancy-desk keeps its own architecture (no server, no store: D3, D4), so the specification's store,
forge reflection, server sessions and waitlist are not taken.

1. Done: Needs you (V26), and the sources footer (B7).
2. New and Changed marks per viewer, kept in the browser, only after a complete read (§2.14).
3. Typed search (`type:`, `repo:`, `seat:`, `label:`, `priority:`) over open, moves, conflicts, epics and closed, with
   its refusals, and a Ctrl-K command palette (V15, V1).
4. Epics: the kind chips and the number field (V7); Closed: the repository select (V9).
5. The Upstream board, read only (V27); its approval is a write and joins RM4's sitting.
6. Asked, not yet decided: a page for each repository's research plans, its arms in plain words.
