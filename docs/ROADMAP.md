# Roadmap

Open work only, in order. Each item is a section `## RMn — name` with a line saying its state and its
owner. A done item leaves this file; `docs/CHANGELOG.md` says what landed.

## RM1 — The design: what the front shows first

State: unattended. Owner: lead.

Settled already: the purpose and stack (D2), static with the browser calling GitHub's API on the person's pasted
token (D3), the desk's reading ported to TypeScript and held to the kit's Python (D4). Survey the kit's
`classes/desk/export.schema.json` and `export.py`, `classes/desk/PROTOCOL.md` (the answer paths, the inbox's
kinds, who may answer), `bin/seats-export.py`, the organisation app's permissions, and winternewt/deskboard as
prior art; then settle with the maintainer what the first screen shows. File D3's remaining kit gap (the inbox's
kinds over GitHub) on the kit's issues. Fill CLAUDE.md §3 and §4 in the commit that lays the first code.

## RM2 — The desk's reading in TypeScript, with its conformance test

State: after RM1. Owner: lead.

D4: the port of `export.py` and the desk modules it reads, over a frozen desk snapshot as fixture, CI running the
kit's own `export.py` beside it and requiring the same document. Python in CI only.

## RM3 — The first screen, built

State: after RM2. Owner: lead.

The screen RM1 settles, over the port's reading of the live desk, checked against it before it is called working.
