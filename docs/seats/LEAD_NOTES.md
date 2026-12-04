# Lead — notes

The state the seat's last holder left, for the next one.

## State (2026-12-04)

- **The roadmap is empty.** RM2, the port of the kit's desk reading (`src/lib/kit/`, docs/KIT_PORT.md), and RM3, the
  page in the kit's order, both landed. The next item comes from the maintainer.
- **The conformance expectation** (`conformance/expected.json`) is from the kit at v0.1.255. When the pin moves:
  `KIT=<kit checkout at the new tag> bun conformance/kit.ts`, then `bun test`; port whatever fails. CI regenerates it
  only where a `KIT_TOKEN` secret can read the kit's private repository; none is set, and CI says so with a warning.
- **Sign in with GitHub** waits only on the App's client secret. The maintainer's App "fancy-desk" exists (App ID and
  Client ID are in the machine's untracked `.env`); `GITHUB_CLIENT_SECRET` there is empty until they generate one and
  put it in. Never relay the secret through chat or a commit.
- Another session, as the maintainer, pushed the redesign, the Seats and Health views and answering from the card
  (D7) on the night of 2026-12-03. Fetch before every push.

## To do (unattended unless the maintainer is present and asks)

- Done 2026-12-04: the adoption retro (kit #908), the first-seating report to the seat-builder. The picture: no seat on this host can draw it (no Cursor agent here; mitoage/lead confirmed in #agent-chat>avatars, 2026-12-04). It waits for a seat on a machine with one; once a reply carries it: `watchdog.py avatar lead --from ID --says TEXT`.

- The page reads the open issues twice (REST for the cards, the kit's GraphQL for the reading) and every closed issue
  on each load (about 7 s on the live desk). Make the cards read from the kit's issue nodes once that is wanted.
- The cards' new chips, default line and option buttons have been checked by type-check and build only, not seen in
  a browser yet.
