| `stats.ts` | `classes/desk/stats.py --json` (`buildStats`: the figures and one row per question, over the same `DeskSource`) |
# The port of the kit's desk reading

`src/lib/kit/` is a TypeScript port of the desk reading in the seats kit
([agent-seat-blueprints](https://github.com/winternewt/agent-seat-blueprints)), at the version `.claude/settings.json`
pins (D4). Given what a desk source serves, `buildExport` prints the document the kit's `classes/desk/export.py`
prints (schema 1, its keys as the kit's `export.schema.json` pins them). That means the questions in the kit's own
order, each with its bucket, priority, options, default, comments and how each comment reads. It also gives the
late answers, the epics, the trial's pairs, the stamps, the relayed context, the order's history and the repositories.

## What maps to what

| Here | The kit's |
| --- | --- |
| `py.ts` | Python's own behaviour the document depends on: `splitlines`, `repr`, `isoformat`, tuple order, `random.Random(seed).choice`, `math.fsum` |
| `toml.ts` | `deskfile.read_config` (the TOML subset) |
| `deskfile.ts` | `classes/desk/deskfile.py`, data contract 2: event lines, `Question`, majorities, buckets, categories, the order |
| `forge.ts` | `classes/desk/forge.py` (`to_question`, epics, `cut`) and `drivers/github/issues.py` (its GraphQL queries, run from the browser) |
| `priority.ts` | `classes/desk/priority.py` |
| `trial.ts` | `classes/desk/trial.py`, the part the export reads (`read_rows`, the knockout, `choose`, `parse_showing`, `as_verdict`) |
| `inbox.ts` | `classes/desk/desk_inbox.py`: the inbox's file format, its files and its forge submissions with their receipts |
| `export.ts` | `classes/desk/export.py` (`buildExport`, and the `DeskSource` it reads) |
| `github-source.ts` | the desk source the page uses: GitHub's API with the person's token |

## Where it differs, and why

- **Two keys a browser cannot know.** `desk.mover` is the kit's record of its mover's last run, which the kit keeps
  on the machine that runs the mover. `desk.read` is the age of the kit's kept copy of the desk. The page reads fresh,
  so its `read` is the time of its own read, and its `mover` is said as unknown. The conformance test leaves both out.
- **The inbox's files are unknown in the browser.** The kit never commits the files of the desk's inbox/; they live in
  one clone. The page reads the inbox's forge submissions (an issue labelled with an inbox kind, or a comment tagged on
  its first line) from the issues, as the kit does, and adds a key, `inbox_why`, saying the files are not read; a key
  added is allowed by the schema. A file's word on a question is missing from its `with_secretary`, and a pair the
  person starred in a file but the secretary has not recorded yet is not seen by the trial.
- **The desk's secretary is read from its committed `.blueprints.toml`.** The kit reads it from its clone, else
  through its kept copy; the page through GitHub's contents API. Unreadable, a receipt stays unverified and a Done
  the secretary relays is no Done of the person's, as in the kit. The fixture always names its secretary, so that
  unknown case is not compared.
- **The order's history comes from GitHub's commit list.** The kit runs `git log` over its clone. The commits and
  their order are the same, but GitHub gives a committer's time in UTC (`…Z`), where git's `%cI` keeps the
  committer's own offset.
  Git itself differs: from about 2.47 it writes a UTC committer date as `Z` in `%cI`, before that as `+00:00`, and the
  kit passes the string on. The fixture's history therefore carries no UTC date, so the expectation does not depend on
  the git that made it.
- **Text handling.** JavaScript's `\w`, `\d` and `\b` are ASCII where Python's are Unicode. A field name or option
  number written with non-ASCII digits or letters could read differently. Nothing the kit writes uses them.
- **A sum of floats is exactly rounded.** The "relative" formula adds its four weighted standings with `math.fsum`
  from the kit at v0.1.362 (kit #1084, which this port reported: Python 3.12's `sum()` compensates where 3.11's does
  not, and a near-tie broke differently). `py.ts`'s `fsum` ports CPython's: it agreed with Python's `math.fsum` on
  20,000 random sums, 26 of them sums where 3.12's `sum()` gives another value.

## How it is held to the kit

`conformance/fixture.ts` is a made-up desk, with no real question, person or repository. It has one question of each
bucket, plus the cases the reading turns on: a majority of three, a reconciliation, a conflict, a partial answer, a
relayed note, a late answer, an epic with children open and closed, a blocking epic, the owner's stamps, inbox files
good and bad, forge submissions pending, relayed and refused, the person's quiet hours across a clock change, a Your
move ended by its asker, by the person and by the secretary relaying them, one retracted, deadlines with a reason and
unreadable, a list with each item's default, trial.tsv with a card that stays, a question written with CRLF line ends, posts recorded upstream after an ask-back (only Upstream lines, and with a word more), and an order history with a repeated
spelling. `src/lib/kit/quiet.test.ts` holds a quiet window that starts inside the hour a clock change skips or
repeats, which the fixture's window cannot reach, to what the kit's own `answer_by` printed.

- `bun conformance/kit.ts`, with `KIT` set to a checkout of the kit at the pinned tag, runs the kit's own `export.py`
  on that fixture, using the kit's fake `gh` and Python from uv. It writes what the kit printed to
  `conformance/expected.json`, and the kit's version to `conformance/expected.kit`. It runs the kit's `stats.py --json` on
  the same fixture at the same `--now` too, into `conformance/expected-stats.json`.
- `bun test` writes the fixture afresh, runs the port on it and requires the same document: question by question,
  key by key, the same exit status. It also checks that `expected.kit` names the pinned version, so moving the pin
  without regenerating fails.
- `conformance/stats.test.ts` holds the port of the stats to `expected-stats.json` the same way: figure by figure, row
  by row, in the same order. The fixture has a withdrawn question before the answered ones (the split sorts by count),
  a sitting of three relayed answers marked with what they took and one of a single answer (the fatigue line), a Your
  move past its deadline and one long standing with none, a question with its asker exactly a week, and a Term of 0
  days, which both read as 0 since the kit's v0.1.370 (kit #1206; before it the stats read it as the desk's term).

Each rule was checked by breaking it: a tag's severity shift, the seeded A/B draw and the majority rule each made the
test fail when changed. A run against the live desk on 2026-12-04 agreed with the kit's `export.py` at the same
`--now`: the same questions in the same order, every field equal, the same trial pairs. `with_secretary` was left
out of that comparison because the clone's inbox was empty. At the move to v0.1.344 (2026-12-07), breaking the
quiet window, the Done that settles a move, the receipt's secretary check, the Done of someone who may not end a move
and the walk across a clock change each made a test fail. For the stats (2026-12-07): breaking the decision after a
withdrawal, the split's sort, the Term of 0, the week's boundary for a question with its asker, the fatigue count, a
move's deadline end and the retracted withdrawal each made a test fail; and a run against the live desk agreed with the
kit's `stats.py --json` at the same `--now`: every figure, and all 141 rows field by field.

**When the pin moves:** check out the kit at the new tag, run `bun conformance/kit.ts`, and run `bun test`. Port
every rule the diff shows changed until it passes, then commit the new expectation with the port.

## Licence

The ported code is derived from agent-seat-blueprints under its MIT License:

```
MIT License

Copyright (c) 2026 winternewt

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
