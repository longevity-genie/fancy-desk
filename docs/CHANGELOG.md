# Changelog

Newest first.

## Unreleased
- The kit's pin moves to v0.8.59, then v0.8.60. A forge error's short message is now named by the code that raises it, never guessed from the error's text, as the kit now does.
- The kit's pin moves to v0.8.49, then v0.8.50, v0.8.51, v0.8.52, v0.8.53, v0.8.54, v0.8.55, v0.8.56, v0.8.57 and v0.8.58. The kit's desk reading did not change, so the port stays as it is.
- The kit's pin moves to v0.8.48, and the port follows v0.8.45: a whole read of the desk asks 25 issues a page, not
  50, since the forge cut nested lists without a word at 50 on a large desk.
- The kit's pin moves to v0.8.43, and the port follows it. A numbered list that restarts at 1 right after an Options
  list no longer counts as headed by that list's heading.
- The kit's pin moves to v0.8.39, then v0.8.40 and v0.8.41, with no change to the desk reading, then v0.8.42. Its issue query now also asks for a parent's
  repository and for close and reopen events, and the port asks the same; nothing reads them yet.
- The kit's pin moves to v0.8.38, and the port follows v0.8.37. The desk's open and closed issues are read as one
  view: an issue that moved between the two reads counts once, in its later state, and one whose readings cannot be
  ordered is left out as unknown. The inbox now lists the open questions' entries first, as the kit does.
- The kit's pin moves to v0.8.33, then v0.8.34, v0.8.35 and v0.8.36. The kit's desk reading did not change, so the port stays as it is.
- The kit's pin moves to v0.8.32, and the port follows it. A forge error and a missing desk now also carry a short
  reason that leaves out paths and the forge's raw reply, for a page that shows it.
- The kit's pin moves to v0.8.31, and the port follows it. A time with no zone is still refused with the same
  message, and the refusal now also carries a short reason without the quoted input, for a page that shows it.
- The kit's pin moves to v0.8.28, then v0.8.29 and v0.8.30. The kit's desk reading did not change, so the port stays as it is.
- The kit's pin moves to v0.8.27, and the port follows it. A read of one state's issues now stops when GitHub returns
  an issue in another state, so a closed question can never be shown as open. The thumbs-up read asks each issue's
  state for the same check. The new tests in `src/lib/kit/forge.test.ts` fail on the old code.
- The kit's pin moves to v0.8.26, and the port follows it. An unfinished question still has its term read, so
  whatever reads the term meets the days written. A malformed term is the question's problem only when no other
  field stopped it first. The new tests in `src/lib/kit/deskfile.test.ts` fail on the old code.
- The kit's pin moves to v0.8.25. The kit's desk reading did not change, so the port stays as it is.
- The kit's pin moves to v0.8.24, and the port follows it. A GitHub error no longer copies the answer's text into the
  message, since that text may hold what was read. A follow-on page of an issue's comments, labels or label events
  that has no paging information now stops the read, where it was taken as the last page.
- The kit's pin moves to v0.8.18, then v0.8.19, v0.8.20, v0.8.21, v0.8.22 and v0.8.23. The kit's desk reading did not change, so the port stays as it is.
- The kit's pin moves to v0.8.17, and the port follows it. The desk now refuses a forge answer it cannot trust instead
  of reading it. A page with no page status, a blank cursor or a cursor given twice stops the read with an error, where
  the old code could loop forever. The same holds for an issue's own labels, comments and label events, and for an
  answer that carries no data. The new tests in `src/lib/kit/forge.test.ts` hang on the old code.
- The kit's pin moves to v0.8.7, then v0.8.8, v0.8.9, v0.8.11, v0.8.12, v0.8.14 (the kit's emergency rollback), v0.8.15 and v0.8.16. The kit's desk reading did not change since v0.1.413, so the port stays as it is:
  the expectations regenerated from v0.8.7 are the same.
- The kit's pin moves to v0.1.413, and the port follows it. The stats keep each question's filing time when its
  text is incomplete. They read the Asked line where one is written, else the issue's creation, and `filed_source`
  says which. Next up marks an age read from the creation as "since creation". This week's defaults leave out
  unfinished questions. Issues labelled `mirror` are not desk questions. Closed rows carry `reactions`, the owner's
  reactions read from the forge, and `context_count`. Either is "unknown" when it cannot be read: a saved read
  holds no reactions. The fixture gains an unfinished question whose term ends this week, and a mirror.
- The kit's pin moves to v0.1.408, and the port follows it. A question held from the person (label `held`) is hidden
  from the questions and counted apart under its epic (`held`). A question's default now runs one term from when the
  desk could see it: its release from a hold, else its creation. A deadline no longer brings the default earlier.
  A Blocks field that names what waits and then says "nothing else waits" now counts as blocking (kit #1617). The
  desk template is 2.44. The stats document carries `generated` and the desk's id. The fixture gains a held question,
  a released one and such a Blocks field; two of its questions get a Term or a creation time, so that one default
  still falls tomorrow and one in the quiet hours.
- A Research page (`#/research`): each registered repository's `docs/RESEARCH.md` in the research format, read from
  GitHub (its trial branch while the format is a draft), one row per question with its state, answer or next step,
  what it needs from the owner and a dot per arm by verdict; a row opens to its observations, explanations, baselines
  and arms by their sentences. A line that does not read is listed, never dropped.
- D1 amended a third time: one lead again, on the machine that serves the page; the other machine's lead stopped.
- `conformance/kit.ts` runs the kit with uv's own Python 3.12 first: a system 3.12.3 has CPython's inlined-comprehension
  bug, where the kit's stats.py died with UnboundLocalError.
- The desk shows at once (D8): each whole read is kept in this browser, and the next load shows it in about 0.2 s
  under a warning with its time, writes off, until the fresh read (about 6.5 s) replaces it. The saved read is
  replayed through the same code, and a test reads the fixture live, kept and replayed and finds the same document;
  New and Changed marks never advance on it. Seen headless on the live desk, read only.
- The desk reads about 3 s faster (9.3 s to 6.5 s on the live desk, measured from the cluster): the closed issues and
  the closed reactions are read from the start, beside the open issues, instead of the reactions after all the issues;
  the reactions are shared once per load like the issues. The same reads, the same document: a test reads the
  fixture both ways and compares.
- Sign in with GitHub on the live page names no return address, so GitHub returns to the App's own callback URL:
  naming it was refused as "not associated" though the App listed it. A local run still names localhost.
- The research format, draft 0.2, after the trial: a question's Next and Needs (what waits on the owner), a waiting
  state, baselines as nodes and a shared rule, no placeholder lines, a glossary line, a verdict per explanation and
  "real but under the bar", ids only in the id fields.
- The kit's pin moves to v0.1.379: its desk template is 2.40, which the export names (`kit_template`, and a desk
  behind it says so). Its other desk changes are the mover's (a re-read before each close), which the page does not
  port. Breaking the template constant fails a test.
- Epics: retro, dream, interview and build plans are always offered, with counts, then any other kind; an "Epic or
  question #" field keeps that epic, a question's parent epic, or the epics listing it (applied after 250 ms or on
  Enter), with the empty messages the rewrite names. Closed: a repository select ("All repositories", then the closed
  questions' repositories) and "Clear filters". Seen headless on the live desk, read only (it lists no epics now).
- Ctrl-K (or the header's "search"): one box that searches open questions, moves, conflicts, epics and, once read,
  closed ones, with filters `type:`, `repo:`, `seat:`, `label:`, `priority:`, each refused in words when it cannot
  mean anything; Enter opens the first result. From the rewrite specification's V15 and V1.
- New and Changed marks: a question is New or Changed since your last complete visit (its words, labels, comment
  count or update moved), kept in this browser per desk and login; the first visit marks nothing, and a reading that
  was not whole marks and records nothing. Replaces the old "new", which compared only the asking date.
- `docs/RESEARCH_FORMAT.md`, draft 0.1: how a research repository writes its questions and arms for a person and a
  board, ids made from words; for a trial with two research leads before it becomes a kit skill.
- The kit's pin moves from v0.1.371 to v0.1.378. Its desk reading gained one event: `**Upstream:** <URL>`, a
  seat's record that it posted on another project (a GitHub, GitLab or Codeberg issue, pull request or comment). The
  question keeps its state: a post of only such lines is no reply to the owner's question, and a line whose link is
  no tracker's is no event. The port follows; the fixture gained #78 and #79, and each of the three rules, broken,
  fails a test.
- Every page ends with where its data came from: the desk, read live from GitHub as the viewer, how long ago, and
  Partial or Unknown with the reason (a missing time zone, unreadable quiet hours, a failed read); Closed and Stats add
  their own reads. From the rewrite specification's B7.
- The sign-in's desk field checks its owner/name shape again: its pattern was invalid under the `v` flag browsers now
  compile patterns with, so it checked nothing.
- Needs you (`#/t/needs`): Deadlines' decisions and every outstanding move on one page, today, tomorrow and Other
  moves (a passed cutoff, none listed, or later), from the rewrite specification's V26.
- D1 amended again: two leads, one per machine, and the duties they split.
- The kit's pin moves from v0.1.365 to v0.1.371. Its desk reading changed in one place (kit #1206, v0.1.370): the
  stats read a question's Term of 0 days as 0, through the mover's own `term_at`, where they read it as the desk's
  term; such a question now counts among the defaults that stand within the week. The port follows (the fixture's
  #70), and the old rule fails its test.

- The kit's pin moves from v0.1.362 to v0.1.365. Its desk reading changed in one place (kit #1126): a question's
  default ("If nobody answers, ...") ends at a blank line written with CRLF line ends too, where it ran on to the end
  of the body. The port follows; the fixture gained such a question (#77), and the old rule fails its test.
- The kit's pin moves from v0.1.356 to v0.1.362. Its desk reading changed in one place: the "relative" formula adds
  its weighted standings with `math.fsum` (kit #1084, filed from here), so the port's `pySum` (Python 3.12's
  compensated `sum()`) becomes `fsum`, a port of CPython's exactly rounded one. It agreed with Python on 20,000 random
  sums; the tests hold two where the two sums differ. The fixture's expectations came out unchanged.
- One load reads each state of the desk's issues once: `sharedReads` (was `sharedOpen`, `src/lib/desk.ts`) shares the
  closed read as it did the open, and the Stats tab and Closed's chips read the stats port through the load's source.
  On the live desk, read only, the kit's reading with the stats went from the issues read twice per state (10 GraphQL
  requests, 11.4 s) to once (6, 6.5 s). A refresh is a new load and reads anew.
- The page reads the desk's open issues once: the cards take the kit's GraphQL issue nodes, the same read the kit's
  reading uses (`sharedOpen` in `src/lib/desk.ts`), and the REST read of the open issues is gone. A card from a node
  equals the card the REST read gave, for every open issue of the conformance fixture. Closed still reads by REST, a
  page at a time. Checked by the tests and the build, not yet on the live desk.
- `bun run dev`, `build` and `preview` run Astro under Bun's runtime (`bunx --bun astro ...`), so a host whose Node is
  older than Astro accepts builds all the same.
- Closed has a search box (the kit's desk front spec, 7.6): every word must match, case ignored; a number, with or
  without `#`, matches the question's number or a title word; it narrows together with the chips and the filters.
  Checked by its tests and the build only, not yet on the live desk.
- The conformance fixture's order history no longer dates a commit in UTC: newer git writes such a date as `Z`, older
  git as `+00:00`, and the kit passes it on, so the test failed on a machine with an older git than the one that wrote
  the expectation. Same instants, other offsets.
- The kit's pin moves from v0.1.347 to v0.1.356, and the port with it. The desk protocol gained `**Answer retracted:**`
  (kit #1051): the desk's secretary, or the seat that relayed the standing answer, takes the person's answer back, and
  the question is open again; a retraction from anyone else is not read. The port reads it the kit's way: the answers
  before it drop out, a Your move ended before it is open again, and a question closed as answered whose answer was
  retracted counts in the stats as "answer retracted", a Closed chip of the retracted kind. An `Asked:` field in prose,
  not a date, now gives way to the issue's creation time (kit #1028). The fixture gained the cases (#71 to #76). Doing
  so showed a fault of the port's own: the "relative" formula added its weighted standings in a plain loop, where
  Python 3.12 compensates; a near-tie broke the other way and the A/B trial picked another pair. `pySum` follows
  Python now.
- The kit's pin moves from v0.1.344 to v0.1.347 (v0.1.346, then v0.1.347, whose one desk change is to `items.py`, which the
  front does not port). Its desk reading did not change: the export and stats it prints for the
  conformance fixture are the same bytes, so only `conformance/expected.kit` moves. The spec's changes (what a member
  of another access group sees, an unrecorded relation left off the graph) touch the organisation pages, which this
  front does not build.
- **The question pages, a fourth slice** (RM4's rest, but the live write test): **Conflicts** laid out as an epic's
  page, the conflicts on a left nav and the open one beside them (`#/t/conflicts/<n>`); **Closed**'s chips, hiding a
  kind of close as the kit's stats read it (the stats port, read for Closed too) or the stamped ones, remembered per
  browser, nothing hidden at first, no kind hidden while the kinds are unknown; the owner's stamp **Seen, I'm content**
  on a close on the default or a moot withdrawal (their thumbs-up, read back through the export's `stamps`);
  **Pause** on a closed decision (the owner's late answer and a note for the secretary); **Undo my answer** while one's
  own answer settles (the question read again through the port, the comment the kit reads as that person's answer
  deleted, and a note for the secretary); Epics' **all but retros and dreams**; and **Answer and record as more
  important** on a card of the tab's pair. The kit's protocol names no undo, pause or urgent note: Undo and Pause leave
  a plain note opening "Urgent:" (`src/lib/takeback.ts`). Tests round-trip through the port: deleting the comment
  Undo names leaves no answer of that person settling, Pause reads back as that person's late answer, the notes read
  back as notes; each rule checked by breaking it. Seen headless on the live desk, read only (Closed, Epics; the desk
  holds no conflict, so the Conflicts layout was seen empty only).

- **Stats** (the question pages, a third slice): a port of the kit's `stats.py --json` (`src/lib/kit/stats.ts`), held
  to the kit by the conformance test like the export (`conformance/expected-stats.json`, from the kit's own run on the
  fixture, which grew the cases the stats turn on), and a Stats tab: how every question closed, each close reason the
  kit names in its own colour and each other close listed with the line or label that closed it; what stands open,
  the week's defaults and blocking questions, the next three, the last seven days, answers by hour, answered within a
  day and the fatigue line. Unknown is said as unknown. Seen headless on the live desk, where the port agreed with the
  kit's own stats field for field. The tab bar now lists the tabs from the one list the routes read.

- Seen in a browser for the first time (headless, on the live desk, read only): every tab renders. Fixed from what it
  showed: a closed question no longer carries the stale chip, the epic kinds' counts are spaced from their names, an
  empty Epics tab no longer shows an empty epic's panel, and "1 comment" is singular.

- The rest of the question pages, a second slice (desk #140's default, RM4): the **inbox writes** over GitHub, as the
  kit's forge forms (a context request, a note and a message to the asking seat as tagged comments on the question; a
  note on the desk, the project order and the A/B star as issues labelled `inbox:note`, `inbox:order`,
  `inbox:star`), each held by its test to read back through the port's own inbox reader as a well-formed entry of its
  kind (`src/lib/inbox-write.ts`). `inbox:pending` goes on each question an entry holds before it is posted, by the
  port's own matcher; a label that fails is said and the entry still goes; an entry that fails takes its labels off
  again. The owner's own instruments (context, order, star) are offered to anyone else disabled, with why. The A/B
  pair shows above Blocking and Open, each its own category's, only while no filter is on. **Epics**: the kinds from
  the data (build and interview even at zero), a left nav of open epics with open of total (unknown where the forge
  did not count), the findings rendered above, the open children as cards; Blocking's epic labels open it.
  **Closed**: closed questions from GitHub, 100 a page, with the late-answer box; the filters hold across pages.
  Interview and build epics are no longer listed as questions on All (the page's own raw reading now takes every
  kind the kit reads as an epic). Not seen in a browser.

- The question pages, a first slice of the kit's desk front specification (desk #140's default): tabs for
  **Deadlines** (the home: today and tomorrow in the desk's time zone by the kit's `answer_day`, else the local date
  of `default_at`; a passed day is today's, marked past; the quiet hours' answer-by time shown; both days empty opens
  Blocking and greys the tab), **Blocking** and **Open** (by the kit's `category`; Blocking's count is
  `blocking_count`, "?" when unknown; open blocking epics as labels, never cards), **Your moves** (the move, how long
  it waited, a finished move marked done while it settles; the owner's Mark as done reads the open issues again
  through the port and posts `**Done:**` only if the move still stands as shown, refusing a read that fails as
  unknown; anyone else sees it disabled, saying why), **Conflicts** (the analysis, each person's latest answer in a
  stable colour, the conflict's options with the answer form) and **All**. The address carries the tab
  (`#/t/<tab>`, `#/t/<tab>/p/<repo>`); old `#/p/<repo>` links open that project's home. Cards gain the kit's
  due phrase, when the default stands, each item's declared default, "with the secretary" and any Stuck line. With the
  kit's reading unknown, every tab but All says unknown and why. Logic in `src/lib/views.ts`, tested against the
  conformance fixture's own expectation; not seen in a browser yet.

- The kit's pin moves from v0.1.255 to v0.1.344, and the port of its desk reading (`src/lib/kit/`) with it. The
  export now carries when each question closes on its default (`default_at`), the person's quiet hours and the time to
  answer by (`answer_by`, `answer_day`, `default_in_quiet_hours`; the desk's `quiet_start`, `quiet_end`,
  `waking_day`), the Done that ended a Your move and whose it was (`move_done`, a Your move now also ends by the
  person's own Done, or is retracted), each epic's blocking and `blocking_count`, the interview and build epics, each
  item's declared default on a list, deadlines with a reason, and the inbox's forge submissions (an issue labelled
  with an inbox kind, or a comment tagged on its first line), pending until the desk's secretary posts its receipt.
  In the browser those forge submissions are now read; only the clone's inbox files stay unknown. The conformance
  fixture covers each new rule, and `src/lib/kit/quiet.test.ts` holds the quiet hours across a clock change to the
  kit's own `answer_by`. The seat itself still runs the old release until it is moved (the kit's move-to-tag).

- Answers in the form the kit reads as the person's: the desk's owner answers with `A:`, a collaborator with
  `**Answer:**` and `**Answered by:** <login>`. A collaborator's `A:` was a plain comment to the kit, so their answers
  never counted. With the owner unknown (the kit's reading failed) an answer is refused, never guessed. Bold keys in the
  person's words (`**Withdrawn:**`, `**Stuck:**`, `**Answer (items 2):**`) are softened in every post, so they never
  read as a protocol line. Found against the kit's desk front specification (kit commit a217fef3), relayed to this
  repository's lead.

- The page in the kit's order (RM3): the port of the kit's reading runs beside the issue read, and the All view, each
  project and each seat list questions as the kit's queue does. Each card shows its P and place in the queue, and its
  state when it is not waiting on you, with an unfinished question's missing field. An unfolded card shows the
  question's default, and its options as buttons that fill the answer box (one word per item for a list). Where the
  kit's reading cannot be made, the page says why and falls back to severity, then age. The inbox's other kinds over
  the forge are filed on the kit (winternewt/agent-seat-blueprints#907). Checked by type-check, build, and the port's
  run on the live desk; the cards themselves not yet seen in a browser.

- The kit's desk reading ported to TypeScript (D4, `src/lib/kit/`, docs/KIT_PORT.md). The export document is computed
  in the browser from GitHub's API: the kit's order, buckets, priorities, options, defaults, comment readings, late
  answers, epics, trial pairs, stamps, context, order history and repositories. It is held to the kit's own
  `export.py` by a conformance test over a made-up fixture desk (`conformance/`). That test equals the kit's document
  key for key at v0.1.255, and fails when a tag shift, the seeded A/B draw or the majority rule is broken. On the live
  desk it agreed with the kit's `export.py` in full: 89 questions, the same order and fields, the same trial pairs.
- README: a copy-paste quick start (install, `.env`, the page, the exchange, stopping the background dev server), the pasted token first as the no-setup way, the `.env` lines and the deploy as blocks.
- `bun run dev` replaces a dev server already running (`astro dev --force`) instead of refusing to start.
- A failed sign-in now shows its reason on the sign-in form (it was computed once, before the failure, and never shown); an exchange that does not answer says so and names `bun run auth`.
- A desk that cannot be read now shows why on the sign-in form instead of hanging on "Reading the desk…" (reading a failed resource re-threw inside the update meant to show it); a 404 names the uninstalled App as a cause.
- Every error is a red panel of its own, titled by what failed, with the reason and the API path apart. A desk that cannot be read keeps you on the desk view with **Try again** and **sign out**, instead of sending you back to the sign-in form; the sign-in form keeps only sign-in failures.
- A question's seat chip filters the view by that seat, on the All view too (`#/?seat=<seat>`); the seat filter bar now also shows on All.
- Severity badges and every label are chips that filter the view (`?sev=<1-4>`, `?label=<label>`), combinable with the seat filter; labels beyond the parsed seat/tag/severity now show on the card; active filters list above the cards with ✕ to drop each. A click anywhere on a card unfolds the question text.
- A card unfolds to its question and comments rendered as GitHub-flavoured markdown (marked + DOMPurify: sanitized, since the page holds the person's token), and replies from the card: **Answer (A:)** with the kit's mark, **Comment** as written, each under the person's own login (D7). The title no longer links out; a GitHub mark on the card does. The App's Issues permission becomes Read and write.
- From Astra's review: keyboard triage (j/k walk the cards, enter/o unfolds, a opens the reply box, x opens GitHub, esc folds) and questions asked since your last visit marked **new**, with a count in the caveat line (this browser's memory, localStorage).
- The look redone on mitoage's design system (D2), fancy-desk's own palette: a three-tier token file (`src/styles/tokens.css`), tinted paper with white cards and soft navy shadows, pills and gradient active states, Nunito at 600/800/900, severity as bar/ink/on tone pairs surviving dark mode, fluid type scale, reduced-motion respected. From Fable's design review against the mitoage clone.
- From Astra's review, the rest of the small ones: a **Seats** view (every seat's open load, worst severity, the longest-waiting first — which answer frees the most), a **Health** view (questions per project and severity, each cell a link to that slice, with a **hygiene** list of questions the kit would struggle to read: no severity, no seat:, no repo:, doubled labels, an unregistered repo: — unknown when repos.toml is unreadable), and a **stale** mark on questions waiting longer than a threshold set on the page itself (default 7 days, kept in this browser). Also fixed: the island died on mount ("Cannot access shown before initialization" — a memo created before the memo it read), leaving the whole page blank.

- "Sign in with GitHub" (D6): a GitHub App's login, with `auth/exchange.ts` swapping the code for the token (a Worker, or `bun run auth`); the token renews itself; the pasted token stays as a fallback. Tested: the exchange's refusals, and under Bun its preflight and a 400; not yet run end to end against a real App, which needs the organisation's App first.

- The first screen (D5): sign in with a GitHub token, every open question of the desk in one list or per project and seat, from GitHub's API in the browser; interim order by severity and age. Checked against the live desk: all 88 open questions listed, in 16 projects. Not yet: the kit's priority order and answering (RM2, RM3).

- The seats kit adopted: one seat, `lead` (D1); CLAUDE.md, the roadmap, the decisions and this file laid.
- What the repository is, and its stack, recorded (D2): a front for a seats-kit desk on dna-seq/mitoage's stack.
- Static, calling GitHub's API from the browser with each person's pasted token (D3).
- The desk's reading to be ported to TypeScript, held to the kit's Python by a conformance test (D4).
