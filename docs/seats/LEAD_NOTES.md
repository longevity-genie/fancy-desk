# Lead — notes

The state the seat's last holder left, for the next one.

## State (2026-12-04)

- **The roadmap holds RM4**: only trying the page's writes once on the live desk, with the maintainer present. Every
  question page has landed (2026-12-07): Deadlines, Blocking, Open, Your moves, Conflicts (a left nav); the inbox
  writes, the A/B pair, Epics (with "all but retros and dreams"), Closed (chips, stamp, Pause); Undo; Stats (a port of
  the kit's `stats.py --json`, agreeing with the kit on the live desk 2026-12-07). Undo and Pause leave a plain note
  opening "Urgent:", since the kit's protocol names no urgent note.
- **The kit is pinned at v0.1.379** (v0.1.344 on 2026-12-07, v0.1.347 on 2026-12-08, v0.1.356 on 2026-12-10, v0.1.362 and v0.1.365 on 2026-12-11, v0.1.371 on 2026-12-13, v0.1.378 and v0.1.379 on 2026-12-14, in the repository: `.claude/settings.json`, the port and
  `conformance/expected.json` and `expected-stats.json` together). The seat itself runs the kit at the machine's pin (v0.1.367 since 2026-12-12).
- **The conformance expectations** (`conformance/expected.json`, `expected-stats.json`) are from the kit at v0.1.379. When the pin moves:
  `KIT=<kit checkout at the new tag> bun conformance/kit.ts`, then `bun test`; port whatever fails. CI regenerates it
  only where a `KIT_TOKEN` secret can read the kit's private repository; none is set, and CI says so with a warning.
- **Sign in with GitHub:** the App's client secret is in this machine's untracked `.env` since 2026-12-14 (Anton dropped
  it in; checked against GitHub's token endpoint: the client credentials pass). It never goes through chat or a commit.
  The live page at https://desk.glucosedao.org is the other lead's deploy, which needs the secret placed there by hand.
- Another session, as the maintainer, pushed the redesign, the Seats and Health views and answering from the card
  (D7) on the night of 2026-12-03. Fetch before every push.

## To do (unattended unless the maintainer is present and asks)

- **Two leads since 2026-12-10**, one on each of two machines (the maintainer asked for it, so the two machines
  talk; topic `#fancy-desk > two leads`). Split agreed there: the first seated keeps the roadmap, RM4 and desk #140;
  the second takes what is handed to it, first the search box on Closed (the spec's Closed page). Both push main: fetch first.
  Duties (2026-12-12): this lead keeps the milestones duty (the `#fancy-desk>state` post, from `LEAD_STATE.md` beside
  this file, by `watchdog.py keep lead state ...`, and a `milestones` post per landed result); the other takes upstream-index.

- **Decisions backfill (kit D267): done 2026-12-13.** One session, 2026-12-03 to 2026-12-08: every decision in it is
  D1 to D7 already. Two leads went in as D1, amended again, by the other lead,
  who heard the maintainer say it (3be04eb). Each new decision goes into `docs/DECISIONS.md` as it is made.

- **Asked of the maintainer 2026-12-07, desk #140:** how far to take the page toward the kit's desk front specification
  (`docs/DESK_FRONT_SPEC.md` at kit commit a217fef3, relayed by the desk's secretary; not committed here, the kit is
  private): (a) move the pin and add the question pages (Deadlines, Blocking/Open, Your moves, Conflicts, Epics,
  Closed, Stats) and the inbox writes, (b) only the fixes, (c) all of it, the organisation pages too. Default (a).
  Its fixes landed in 58c0b0c (collaborator answers, softened keys); its no-Contents App does not fit D4's port.
  Under its default, (a) is under way: the pin move and the port to v0.1.344 are done, and the first slice of the
  question pages (Deadlines, Blocking, Open, Your moves, Conflicts) landed 2026-12-07; the second (the inbox writes, the A/B pair, Epics, Closed) landed the same day; the rest is RM4 on the roadmap.
  The inbox writes need the desk to carry the labels `inbox:pending`, `inbox:note`, `inbox:order` and `inbox:star`:
  the page adds labels but cannot create them (a refused add is said on the card, and the entry still goes; an issue
  opened with a label the desk lacks fails, and says so).

- Done 2026-12-04: the adoption retro (kit #908), the first-seating report to the seat-builder. The picture is set (a lyrebird), drawn by Codex here: the kit draws only through Cursor, which this host lacks, but `codex exec` with its image tool draws one, then `watchdog.py avatar SEAT IMAGE --says TEXT` (TEXT at most 50 characters).

- The page reads every closed issue on each load, for the kit's reading (about 7 s on the live desk, with the open ones).
- Seen headless on 2026-12-07: `bun run build`, `bunx astro preview`, then playwright-core (a scratch install) with the
  machine's Chromium headless shell from the Playwright cache, the token set in localStorage, Chromium told the proxy
  and to bypass it for localhost. Read only: nothing posted. The writes (answers, inbox, Done) have not been tried live.

- **Duties (as of 2026-12-14, the last handoff):** this lead keeps the roadmap, RM4, desk #140, the `state` post, a `milestones` post per landed result, the daily line and the kit pin; the other lead holds RM5 (the desk rewrite) and the research-plans board. Upstream-index: no PyPI upstream; the kit pin is moved by the lead. No watcher.

- **RM5 (2026-12-14), this machine's:** Needs you and the sources footer landed (19c1ab1, 17b7294). The mockup of
  New/Changed marks and Ctrl-K went to Anton in `#fancy-desk>general chat` (649820194) with a default: build as drawn
  if unanswered. Anton's rule: a UI change is shown as a picture before it is built. Asked of him: a research-plans
  page and a kit wish on naming arms (649820116), default both. Headless check: astro preview on :4399, playwright-core
  in the scratchpad, fill desk and token fields after 3 s of hydration.

- **Serving on this machine (2026-12-14):** the address is `desk.glucosedao.org` (Anton), not fancy-desk.glucosedao.org; every rebuild uses `SITE_URL=https://desk.glucosedao.org bun run build`. Live once Anton adds the DNS record and the Caddy block.

- **Build with umask 002** (2026-12-14): a build run under a private umask left dist/ unreadable to Caddy and the live page 404ed. `.env` alone is 0600.

- **Load speed (2026-12-14):** done. 0d79ec3 (reactions beside issues, 9.3 s to 6.5 s) and 3b439c7 (D8: the last read
  shown at once under a warning, writes off until the fresh read lands). The OVH deploy is the other lead's: asked to
  rebuild (650028320).
- **Asked by Anton (650027423):** stop this machine's lead and keep only the OVH one? Recommended yes; on his word,
  hand everything (roadmap, RM4, desk #140, state and milestones posts, daily line, kit pin) to the OVH lead
  by `hand.sh`, then release the seat. The kit pin needs the private kit repository readable there. No summary page
  (Anton: "needs you is ok").
