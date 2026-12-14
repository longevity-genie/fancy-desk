# The research format, draft 0.2

How a research repository writes its questions and arms so a person can read them at a glance and fancy-desk can
show them as a board. A draft for a trial (2026-12-14): two research leads restructure their existing arms into it,
and a reviewer reads the result as several kinds of reader. It changes after the trial; it becomes a seats-kit skill
only once it reads well.

Drawn from: the five research repositories' own files (kron-genome-paper's claims table, metabonet's arm ledger,
glucosuite-ml's roadmap and run log, kron-fm's notes), kron-fm/astra's advice, the argument map's node kinds, and
the maintainer's rule that people do not remember letter-and-number names.

## Rules

1. **One file per repository**, `docs/RESEARCH.md`, its first line `format: research 0.2`.
2. **A question leads, in plain words**, as a `##` heading someone could answer with yes, no or a number. Arms,
   explanations and results sit under the question they serve, never on their own.
3. **Every id is made from words**, short and lower-case, written after the heading as `{#bin-width-swap}`. Never a
   letter and a number. An old code (P, C31, W21.78) is kept on an `**Aliases:**` line, so it is still found by
   search, and never shown first.
4. **Write twice per arm**: before launch (what changes, against what, what result would change our mind) and after
   scoring (the verdict, why, and what it led to). Nothing in between is typed by hand: jobs, checkpoints and scores
   come from scripts, on the `**Runs:**` and `**Result:**` lines, or are left out.
5. **What suggested an idea is kept apart from what tested it.** An explanation names its origin on `**Suggested
   by:**`; only an arm that tested it counts for or against it.
6. **Conflicting evidence stays visible** after an arm closes: a contradicted explanation is marked so, never
   deleted.
7. **Long reasoning goes in a linked file**, never in a field. Each field is one line.
8. **The state of a run is not its verdict.** A finished job waiting for its test is `running`, not `scored`.
9. **Every open question says its next step** on `**Next:**`, and what it needs from the owner on `**Needs:**`
   when it waits on them; a question with nothing to do and nothing needed is `waiting: <on what>`, never silent.
10. **No script, no line.** `**Runs:**` and `**Result:**` are left out until a script fills them, or written by hand
    as one link to the ledger row; never a placeholder.
11. **Controls are nodes.** A baseline the arms compare against is a `### Baseline:` with its own id, and arms name it
    on `**Control:**`. A decision rule several arms share is the question's `**Rule:**`; an arm then says
    `**Would change our mind:** rule`.
12. **A glossary line** under the format line names each metric and in-house term the file uses, or links to one.
13. **Messages and old codes are sources, not ids.** A chat message or an old code goes on `**Seen in:**` or
    `**Aliases:**`, never on `**Suggested by:**`, `**Tests:**` or `**Control:**`, which hold ids only.

## Shape

```markdown
format: research 0.2
glossary: AUPRC, the area under the precision-recall curve, higher is better

## Does the bin width cause the 32 bp and 64 bp models to trade places? {#bin-width-swap}
**State:** open
**Owner:** kron-fm/dna-trainer
**Next:** score the retrained 64 bp model on the short-range tasks — dna-trainer
**Needs:** nothing from the owner
**Rule:** a gap under 0.005 AUPRC on the held-out set means no effect
**Aliases:** P

### Baseline: the 32 bp run, as trained {#run-32-bp}
**Seen in:** <a link to its run>

### Observation: the two models trade places across tasks {#models-trade-places}
**Seen in:** <a link to the plot or the run that showed it>

### Explanation: narrower bins help short-range tasks {#narrow-bins-help-short-range}
**Suggested by:** models-trade-places
**Predicts:** the 32 bp model leads on tasks under 1 kb and loses its lead above 10 kb
**Against it would be:** the gap staying the same when only the bin width differs
**Status:** untested

### Arm: retrain the 64 bp model with the 32 bp schedule {#retrain-64-same-schedule}
**Tests:** narrow-bins-help-short-range
**Change:** bin width only; schedule, data and steps as the 32 bp run
**Control:** run-32-bp
**Would change our mind:** rule
**State:** running
```

## Values

| Field | Values |
|---|---|
| question `State` | `open`, `waiting: <on what>`, `answered`, `dropped: <why>` |
| question `Next` | `<action> — <owner>`, several joined by `; ` |
| question `Needs` | one line: the owner's decision it waits on, or `nothing from the owner` |
| question `Answer` | one sentence, once answered |
| explanation `Status` | `untested`, `supported`, `contradicted`, `mixed` |
| arm `State` | `planned`, `running`, `scored`, `blocked: <on what>`, `dropped: <why>` |
| arm `Verdict` | `supports`, `contradicts`, `real but under the bar`, `no effect`, `inconclusive`, then ` — ` and why in one line; an arm testing several explanations writes one `**Verdict (id):**` line each |
| arm `Deviation` | optional, one line: what ran differently from the plan |
| `Tests`, `Control`, `Suggested by` | ids, several separated by `, ` |
| `Aliases` | old codes, on any node |
| arm `Led to` | an id, or `stop` |

Draft 0.2 takes the changes a reviewer ranked after the trial (2026-12-14): it read both trial files as the owner on
a phone, a new collaborator, the lead a week later and a board parser.

An arm is written as `planned` when someone takes the work, not before (kron-fm/astra, after the dna-trainer's
account).

## What the board shows

One row per question: its words, state, next action and owner, and its arms' verdicts as colours. Opening a row
shows the question's observations, explanations and arms as a small map, a dozen nodes, each by its sentence and its
kind as a word; the id only on hover, for linking.
