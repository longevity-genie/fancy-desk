# fancy-desk

A web front for a seats-kit desk ([agent-seat-blueprints](https://github.com/winternewt/agent-seat-blueprints)): every
open question of the desk, all together or per project and seat. It is a static site: your browser reads the desk
straight from GitHub's API with your own token, so the site holds no desk data and nothing passes through a server
of ours.

What it shows today: an **All** view, and a page per project (`#/p/<repo>`) with its seats as filters; each question
as a card with its severity, seat, tag, age and comments, its text one click away, its title linking to the issue.
Not yet: the kit's own priority order and answering from the page (`docs/ROADMAP.md`); until then questions are
listed by severity, then the oldest first.

## Run it locally

1. **Bun**, if you have none: `curl -fsSL https://bun.sh/install | bash` (or `pixi global install bun`).
2. **The code:**

   ```sh
   git clone https://github.com/longevity-genie/fancy-desk
   cd fancy-desk
   bun install
   bun run dev
   ```

   and open http://localhost:4321.

## Connect it to your desk

Two ways to sign in. **Sign in with GitHub** is one click for everyone once an owner of the desk's organisation has
set it up (below); **a pasted token** works with no setup at all.

### Sign in with GitHub (one-time setup by an organisation owner)

1. **Create a GitHub App** owned by the organisation: the organisation's Settings → Developer settings → GitHub Apps →
   New GitHub App.
   - **Name:** e.g. `fancy-desk-<org>`; **Homepage URL:** where the page runs (e.g. http://localhost:4321).
   - **Callback URL:** the page's address with a trailing slash, e.g. `http://localhost:4321/` (add the deployed one
     too; an App takes several). Leave "Request user authorization (OAuth) during installation" off.
   - **Webhook:** untick **Active**.
   - **Repository permissions:** Issues: **Read**, Contents: **Read** (Metadata: Read comes with them).
   - **Where can this GitHub App be installed?** Only on this account. Create it.
2. On the App's page: copy the **Client ID**, and **Generate a new client secret** (shown once).
3. **Install App** → the organisation → **Only select repositories** → the desk repository.
4. **Run the token exchange**, the one small piece a static page cannot do (it swaps GitHub's one-time code for the
   person's token with the App's secret, and keeps nothing). Locally, in a second terminal:

   ```sh
   GITHUB_CLIENT_ID=<client id> GITHUB_CLIENT_SECRET=<client secret> \
   ALLOWED_ORIGINS=http://localhost:4321 bun run auth        # listens on http://localhost:8787
   ```

   Deployed, the same file is a Cloudflare Worker (free): `bunx wrangler deploy auth/exchange.ts --name
   fancy-desk-auth --compatibility-date 2026-12-01`, then `bunx wrangler secret put GITHUB_CLIENT_SECRET` and the two
   other settings as variables (`--var GITHUB_CLIENT_ID:<id> --var ALLOWED_ORIGINS:<page origin>`).
5. **Start the page with the login built in:**

   ```sh
   PUBLIC_GITHUB_CLIENT_ID=<client id> PUBLIC_AUTH_URL=http://localhost:8787 \
   PUBLIC_DESK=longevity-genie/desk bun run dev
   ```

   (`PUBLIC_DESK` only fills the desk field in; `bun run build` takes the same three for a deployed copy.)

On the page: **Sign in with GitHub**, approve once, and you are back on the desk. The token is limited to what the
App may do and what your account may see; it lasts 8 hours and renews itself.

### A pasted token (no setup)

Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token: resource
owner the desk's organisation, **Only select repositories** → the desk, **Issues: Read** and **Contents: Read**. An
organisation that approves fine-grained tokens shows it pending until an owner approves it. Signed in with the GitHub
CLI? `gh auth token` prints one to paste. On the page: the desk as `owner/name`, the token, **Open the desk** (with the
login built in, **Paste a token instead** first).

Either way the token stays in this browser, goes only to GitHub (and, at sign-in, the code through your own
exchange), and **sign out** removes it. Whoever opens the page sees only what their own account may read.

## Deploy

`bun run build` writes the static site into `dist/`; any static host serves it. `SITE_URL` and `BASE_PATH` set
where (`BASE_PATH=/fancy-desk` for a GitHub Pages project site). The build names no desk and holds no data, so
it may be public.

## Commands

| Command | What it does |
| --- | --- |
| `bun install` | install dependencies |
| `bun run dev` | dev server, http://localhost:4321 |
| `bun run build` | build the static site into `dist/` |
| `bun run preview` | serve `dist/` locally |
| `bun run check` | type-check |
| `bun test` | unit tests |
| `bun run auth` | the token exchange for "Sign in with GitHub", on http://localhost:8787 |

The stack is [dna-seq/mitoage](https://github.com/dna-seq/mitoage)'s: TypeScript on Bun, Astro with Solid islands.
Agents working here start from `CLAUDE.md`.
