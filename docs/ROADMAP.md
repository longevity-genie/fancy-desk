# Roadmap

Open work only, in order. Each item is a section `## RMn — name` with a line saying its state and its
owner. A done item leaves this file; `docs/CHANGELOG.md` says what landed.

## RM4 — The page's writes tried once on the live desk

**State:** urgent: Anton answered desk #164 with 1 (2026-12-14): one sitting, he at the page; asked in `#fancy-desk>general chat` to hold it now or name a time. **Owner:** lead.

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
2. Done: New and Changed marks per viewer, kept in the browser, only after a complete read (§2.14).
3. Done: typed search (`type:`, `repo:`, `seat:`, `label:`, `priority:`) over open, moves, conflicts, epics and closed, with
   its refusals, in a Ctrl-K box that also lists the pages (V15, V1). Not taken: listing the page's own controls.
4. Done: Epics, the kind chips and the number field (V7); Closed, the repository select and Clear filters (V9).
7. A Manuscripts page: each repository's `<stem>.card.json` (manuscript-skills' card, schema 1, coming in its next
   release, agreed 2026-12-14): the draft, its Google Doc, open issues by kind and severity. Waits until the first
   card lands, to build against a real one.
5. Waits until the desk has an issue labelled `upstream` (none, any state, on 2026-12-14): the Upstream board,
   read only (V27); its approval is a write and joins RM4's sitting.
6. Done: the Research page, from the format's draft 0.2. Open: the format becoming a kit skill (option (a), filed
   on the kit once two more repositories use it).
   Was: a board of each research repository's questions and arms in plain words. The format, draft 0.1
   (`docs/RESEARCH_FORMAT.md`), is on trial with the glucose forecasting lead and kron-fm's dna-trainer; then a
   reviewer reads their files as several readers, and the board is drawn from them before it is built.
