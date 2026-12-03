# Roadmap

Open work only, in order. Each item is a section `## RMn — name` with a line saying its state and its
owner. A done item leaves this file; `docs/CHANGELOG.md` says what landed.

## RM2 — The desk's reading in TypeScript, with its conformance test

**State:** unattended · **Owner:** lead

D4: the port of `export.py` and the desk modules it reads, over a frozen desk snapshot as fixture, CI running the
kit's own `export.py` beside it and requiring the same document. Python in CI only.

## RM3 — The first screen in the kit's order and states

**State:** after RM2 · **Owner:** lead

The All view and the per-project pages exist (D5), in an interim order (severity, then age), and a card already
answers by an `A:` comment under the person's own login (D7, the kit's D128). Once RM2's port gives the kit's
reading, the views show its order, each question's state (waiting on the person, unfinished, contested, conflict,
notice) and its parsed options and default, so the answer box can offer them. D3's remaining kit gap (the inbox's
kinds over GitHub) is filed on the kit's issues first.
