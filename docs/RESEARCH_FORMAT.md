# The research format, draft 0.1

How a research repository writes its questions and arms so a person can read them at a glance and fancy-desk can
show them as a board. A draft for a trial (2026-12-14): two research leads restructure their existing arms into it,
and a reviewer reads the result as several kinds of reader. It changes after the trial; it becomes a seats-kit skill
only once it reads well.

Drawn from: the five research repositories' own files (kron-genome-paper's claims table, metabonet's arm ledger,
glucosuite-ml's roadmap and run log, kron-fm's notes), kron-fm/astra's advice, the argument map's node kinds, and
the maintainer's rule that people do not remember letter-and-number names.

## Rules

1. **One file per repository**, `docs/RESEARCH.md`, its first line `format: research 0.1`.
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

## Shape

```markdown
format: research 0.1

## Does the bin width cause the 32 bp and 64 bp models to trade places? {#bin-width-swap}
**State:** open
**Owner:** kron-fm/dna-trainer
**Next:** score the retrained 64 bp model on the short-range tasks — dna-trainer
**Aliases:** P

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
**Control:** the 32 bp run
**Would change our mind:** the short-range gap under 0.005 AUPRC on the held-out set
**State:** running
**Runs:** <job ids, commit, branch: filled by a script>
**Result:**
**Verdict:**
**Led to:**
```

## Values

| Field | Values |
|---|---|
| question `State` | `open`, `answered`, `dropped: <why>` |
| question `Answer` | one sentence, once answered |
| explanation `Status` | `untested`, `supported`, `contradicted`, `mixed` |
| arm `State` | `planned`, `running`, `scored`, `blocked: <on what>`, `dropped: <why>` |
| arm `Verdict` | `supports`, `contradicts`, `no effect`, `inconclusive`, then ` — ` and why in one line |
| arm `Led to` | an id, or `stop` |

An arm is written as `planned` when someone takes the work, not before (kron-fm/astra, after the dna-trainer's
account).

## What the board shows

One row per question: its words, state, next action and owner, and its arms' verdicts as colours. Opening a row
shows the question's observations, explanations and arms as a small map, a dozen nodes, each by its sentence and its
kind as a word; the id only on hover, for linking.
