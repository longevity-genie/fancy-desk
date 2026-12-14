# fancy-desk

A web front for a seats-kit desk ([agent-seat-blueprints](https://github.com/winternewt/agent-seat-blueprints)): every
open question of the desk, all together or per project and seat. It is a static site: your browser reads the desk
straight from GitHub's API with your own token, so the site holds no desk data and nothing passes through a server
of ours.

Cards carry **New** or **Changed** since your last complete visit, kept in this browser per desk and login (the first
visit marks nothing; a reading that was not whole marks nothing).

**Ctrl-K** (or **search** in the header) searches the desk: words, a number, and filters `type:` (question, move,
conflict, epic, closed), `repo:`, `seat:`, `label:`, `priority:P1`…`P5`; a filter that cannot mean anything is
refused in words. Closed questions are searched once the Closed page has read them.

**Research** (`#/research`) shows each registered repository's `docs/RESEARCH.md`
(`docs/RESEARCH_FORMAT.md`): a row per question, its state and next step, what it needs from you, a dot per arm by its
verdict; open a row for its observations, explanations, baselines and arms.

Every page ends with its sources: the desk, read live from GitHub as you, how long ago, and **Partial** or
**Unknown** with the reason when the reading is not whole; Closed and Stats name their own reads too.

The question pages, as tabs (the kit's desk front specification, desk #140's default): **Needs you** (`#/t/needs`)
puts on one page what Deadlines lists and every move you owe, by day: a move whose cutoff (its default, else 00:00 UTC
after its written deadline) is still ahead and falls today or tomorrow joins that day, and any other move, its cutoff
passed, none listed or later, stays under **Other moves**, never dropped; its tab carries no number. **Deadlines**, the home
(`#/`), lists what waits on you whose default takes effect today or tomorrow in the desk's time zone, each with that
time, and with the time to answer by when the default falls in your quiet hours; when both days are empty the page
opens on **Blocking** instead. **Blocking** and **Open** split the open questions by the kit's own reading of what
each blocks (Blocking's count is the kit's `blocking_count`, each blocking epic once, shown as a label above the
cards). **Your moves** lists the steps you owe outside the desk, how long each has waited, and a **Mark as done**
for the desk's owner, which reads the question again first and posts nothing if it was closed, withdrawn, or its move
ended or changed meanwhile. **Conflicts** lists the conflicts the secretary could not reconcile on the left, and opens
one beside them (`#/t/conflicts/<n>`): its analysis, each person's answer in a colour of their own, and the answer
box. **Epics** offers each kind the desk's epics carry (build plans and interviews even at none) and "all but retros
and dreams", a list of the open epics with how many of their questions are open of how many,
the chosen epic's findings, and its open questions as cards; a blocking epic's label on Blocking opens it here
(`#/t/epics/<n>`). **Closed** lists closed questions, the most recently changed first, 100 at a time, each with the
answer box for a late answer; the project and seat filters hold across the pages read, and chips hide a kind of close
(as the kit's stats read it) or the ones you stamped, remembered in this browser. The desk's owner may **Pause** a
closed decision (a late answer, "pause this: hold any work on this decision until I answer again", and a note asking
the secretary to tell the asker) and stamp a close on the default or a moot withdrawal **Seen, I'm content** (their
thumbs-up, which the kit reads back). While your own answer settles, **Undo my answer** deletes it, after reading the
question again, and leaves the secretary a note to tell the asker to stop any work begun on it. On a card of the tab's
A/B pair, **Answer and record as more important** posts the answer and the star together (the owner's). **Stats** is the desk counted as
the kit counts it (a port of its `stats.py --json`): how every question closed, each close reason in its own colour and
each close the kit does not name listed with the line or label that closed it, what stands open, the week's defaults
and blocking questions, the last seven days, your answers by hour, answered within a day, and the fatigue line.
**All** is every open question. Every tab works per
project too (`#/t/<tab>/p/<repo>`). Where the kit's reading could not be made, these pages say unknown and why, never
empty.

What goes through the desk's secretary, over GitHub (the kit's inbox forms, under your own login): on an unfolded
card, **ask for context** (the owner's), **a note** and **message the asker** (sent on verbatim to the seat that
asked); on the bar, a **note to the secretary** about the desk and the **project order** (the owner's, checked against
the desk's repositories first; an earlier order of yours still waiting is closed once the new one is open); above
Blocking's and Open's cards while no filter is on, the kit's **A/B pair**, whose star (the owner's) says which matters
more. A note or a star puts `inbox:pending` on the questions it holds first, as the kit asks; when that label cannot
be added, the entry still goes and the page says so. Your bold `**Key:**` lines are softened in every one.

What it shows besides: an **All** view, and a page per project (`#/p/<repo>`), each filterable by seat, severity and
any label (`?seat=<seat>&sev=<1-4>&label=<label>`): a card's seat, severity and label chips are those filters, one
click, and active filters show above the list with a ✕ to drop them. Two more views: **Seats** (every seat's open
load, the longest-waiting first) and **Health** (questions per project and severity, with a hygiene list of
questions the kit would struggle to read); a question waiting longer than the stale threshold (yours to set on the
page, 7 days at first) is marked **stale**. Keyboard: j/k walk the cards, enter unfolds, a answers, x opens GitHub. Each question is a card with its severity, seat,
tag, age and comments; a click anywhere on the card unfolds the question and its comments, rendered as markdown, with
a reply box: **Answer** posts your answer under your own login, in the form the kit reads as yours (the desk's owner
with `A:`, anyone else with `**Answer:**` and `**Answered by:**`), and **Comment** posts as written. Bold keys in your
words are softened, so they never read as one of the protocol's lines. The GitHub mark on a card opens the issue on GitHub.
Questions are listed in the kit's own order, computed in your browser by a port of the kit's reading
(docs/KIT_PORT.md): unfinished first, then what waits on you by the desk's formula, then the other states. Each card
shows its P and place in the queue, its state when it is not waiting on you (with its asker, settling, a collaborator's
answer in your objection window, contested, conflict, your move), and once unfolded the question's default, plus its
options as buttons that fill in the answer. The desk's inbox is never committed, so the page does not see it.

## Quick start

**No Bun yet** (`bun --version` fails)? Install it, then open a new terminal:

```sh
curl -fsSL https://bun.sh/install | bash
```

**No copy of the code yet?**

```sh
git clone https://github.com/longevity-genie/fancy-desk
cd fancy-desk
```

**Then, in the `fancy-desk` folder:** dependencies, the settings file (fill it in: see "Sign in with GitHub" below;
for a pasted token, leave it as it is) and the page on http://localhost:4321, which keeps running in the background (running it again replaces it):

```sh
bun install
cp -n .env.example .env
bun run dev
```

With "Sign in with GitHub", start the token exchange too, in a second terminal in the same folder:

```sh
bun run auth
```

Open http://localhost:4321. To stop the page:

```sh
bunx astro dev stop
```

(`bunx astro dev status` and `bunx astro dev logs` show whether it runs and what it says.) `astro: command not
found` means step 2's `bun install` was skipped.

## Connect it to your desk

Two ways to sign in. **A pasted token** works with no setup at all; **Sign in with GitHub** is one click for
everyone once an owner of the desk's organisation has set it up.

### A pasted token (no setup)

If you are signed in with the GitHub CLI, this prints a token:

```sh
gh auth token
```

Or make a narrow one: Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new
token: resource owner the desk's organisation, **Only select repositories** → the desk, **Issues: Read and write**
(Read serves a viewer; write lets you answer from the page) and **Contents: Read** (an organisation that approves fine-grained tokens shows it pending until an owner approves it).

On the page: **Paste a token instead**, the desk as `owner/name`, the token, **Open the desk**.

### Sign in with GitHub (one-time setup by an organisation owner)

1. **Create a GitHub App** owned by the organisation: the organisation's Settings → Developer settings → GitHub Apps →
   New GitHub App.
   - **Name:** e.g. `fancy-desk-<org>`; **Homepage URL:** `http://localhost:4321`.
   - **Redirect URI** (GitHub's older name for it: Callback URL), under "Identifying and authorizing users":
     `http://localhost:4321/`, with the trailing slash; **Add redirect URI** for the deployed address too. Without
     one, sign-in stops with "This GitHub App must be configured with a callback URL". Leave "Request user
     authorization (OAuth) during installation" off.
   - **Webhook:** untick **Active**.
   - **Repository permissions:** Issues: **Read and write** (write lets you answer from the page; Read-only
     serves a viewer), Contents: **Read-only** (on an existing App: the **Permissions & events** tab). Without
     them the install offers only "No repositories"; without Issues the desk answers "forbidden". A change of
     permissions waits until the installation accepts it.
   - **Where can this GitHub App be installed?** Only on this account. Create it.
2. On the App's page: copy the **Client ID**, and **Generate a new client secret** (shown once).
3. **Install App** → the organisation → **Only select repositories** → the desk repository.
4. **Fill `.env`** (made in step 3 of the quick start; never committed):

   ```sh
   PUBLIC_GITHUB_CLIENT_ID=<the Client ID>
   PUBLIC_AUTH_URL=http://localhost:8787
   PUBLIC_DESK=<owner/desk, e.g. longevity-genie/desk>
   GITHUB_CLIENT_ID=<the same Client ID>
   GITHUB_CLIENT_SECRET=<the client secret>
   ALLOWED_ORIGINS=http://localhost:4321
   ```

5. Restart the page so it picks the settings up, and start the exchange in a second terminal:

   ```sh
   bun run dev
   ```

   ```sh
   bun run auth
   ```

The exchange is the one piece a static page cannot do: it swaps GitHub's one-time code for your token with the App's
secret, and keeps nothing. On the page: **Sign in with GitHub**, approve once, and you are on the desk. The token is
limited to what the App may do and what your account may see; it lasts 8 hours and renews itself.

Either way the token stays in this browser, goes only to GitHub (and, at sign-in, the code through your own
exchange), and **sign out** removes it. Whoever opens the page sees only what their own account may read.

## Deploy

The page is static; any static host serves `dist/`. The build names no desk and holds no data, so it may be public:

```sh
SITE_URL=https://<owner>.github.io BASE_PATH=/fancy-desk PUBLIC_AUTH_URL=https://fancy-desk-auth.<you>.workers.dev bun run build
```

The exchange deploys as a free Cloudflare Worker, the same file:

```sh
bunx wrangler deploy auth/exchange.ts --name fancy-desk-auth --compatibility-date 2026-12-01 \
  --var GITHUB_CLIENT_ID:<the Client ID> --var ALLOWED_ORIGINS:https://<owner>.github.io
bunx wrangler secret put GITHUB_CLIENT_SECRET --name fancy-desk-auth
```

## Commands

| Command | What it does |
| --- | --- |
| `bun install` | install dependencies |
| `bun run dev` | dev server, http://localhost:4321, in the background; again replaces it (`bunx astro dev stop` stops it) |
| `bun run build` | build the static site into `dist/`, under Bun's runtime whatever the host's Node |
| `bun run preview` | serve `dist/` locally |
| `bun run check` | type-check |
| `bun test` | unit tests |
| `bun run auth` | the token exchange for "Sign in with GitHub", on http://localhost:8787 |

The stack is [dna-seq/mitoage](https://github.com/dna-seq/mitoage)'s: TypeScript on Bun, Astro with Solid islands.
Agents working here start from `CLAUDE.md`.
