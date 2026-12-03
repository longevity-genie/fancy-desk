# Roadmap

Open work only, in order. Each item is a section `## RMn — name` with a line saying its state and its
owner. A done item leaves this file; `docs/CHANGELOG.md` says what landed.

## RM1 — The design: what the front shows first, and whether it writes

State: unattended. Owner: lead.

D2 fixes the purpose (the desk's questions, per repository) and the stack (mitoage's). Before code, survey:
the kit's `classes/desk/export.schema.json` and `export.py` docstring, `classes/desk/PROTOCOL.md` (the answer
paths, the inbox's kinds, who may answer), `bin/seats-export.py`, the organisation app's permissions, and
winternewt/deskboard as prior art (what it already does well, what this front adds). Then settle with the
maintainer, one decision at a time: what the first screen shows; read-only first, or answering from day one;
and so where it runs: a static Astro build over an export copied in (mitoage's shape, but nothing private may
reach a public deploy) or Astro served on the desk's host with sign-in. Fill CLAUDE.md §3 and §4 in the commit
that lays the first code.

## RM2 — The first screen, built

State: after RM1. Owner: lead.

The screen RM1 settles, over a real export of the organisation's desk, checked against the live desk before
it is called working.
